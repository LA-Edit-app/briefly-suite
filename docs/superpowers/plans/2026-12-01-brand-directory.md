# Brand Directory and Campaign Titles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give each agency a Brands directory, link every campaign to a brand record picked from that list, and give campaigns their own title (issue #58).

**Architecture:** New `brands` table; `campaigns` gains `brand_id` (authoritative) and `title`, and keeps `brand` text as a copy maintained by a database trigger, so existing readers keep working. A trigger also finds or creates a brand from text, which covers Excel import and older browser tabs. `merge_brands()` combines duplicates. The front end adds a Brands page, a reusable `BrandSelect` picker used everywhere a brand is set, and switches "campaign name" displays from brand to title.

**Tech Stack:** Vite + React 18 + TypeScript, TanStack Query, shadcn/ui (Radix), Tailwind, Supabase (Postgres + RLS), Vitest + Testing Library + jsdom, Playwright (local e2e only).

**Spec:** `docs/superpowers/specs/2026-12-01-brand-directory-design.md`. Read it before starting; this plan argues from it and does not repeat its rationale.

## Global Constraints

- Branch: `feature/58-brand-directory`. Never commit to `main`; the PR is merged only by Eduardo.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; the PR body ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Supabase project `khabdorhychqjwhysbvg`. Production is changed **only** in Task 9, after Eduardo's go-ahead. Earlier tasks may run read-only queries and rolled-back dry runs.
- Never print the Supabase CLI token, service-role key or `.env.local` values. Read the token as: `RAW=$(security find-generic-password -s "Supabase CLI" -w)`, strip a `go-keyring-base64:` prefix with `base64 -d`; call `POST https://api.supabase.com/v1/projects/khabdorhychqjwhysbvg/database/query` with `{"query": ...}`.
- Roles: `admin`, `talent_manager`, `creator`. "Can edit brands" = `current_user_agency_role() <> 'creator'` in SQL; in the UI, `currentRole !== "creator"` (same source the tracker uses for `isCreatorRole`).
- Placeholder brand text that must never become a brand: `Untitled Campaign`, compared case-insensitively after trimming.
- Brand name matching everywhere: `lower(btrim(name))`.
- Copy (exact):
  - Duplicate brand: `A brand called "<name>" already exists.`
  - Delete blocked: `Used by <N> campaigns. Use Merge into… to move them to another brand.` (singular "campaign" when N = 1)
  - Merge confirm: `Move <N> campaigns from <source> to <target> and delete <source>? This can't be undone.`
  - Merge toast: `Merged: <N> campaigns moved to <target>`
  - Required fields: `Title is required`, `Brand is required`
  - Empty directory: `No brands yet. Add your first brand, or they'll be created when you add campaigns.`
  - Import skip: `<N> rows skipped: no brand`
- Styling: theme tokens only (no new colours); Hilquias is changing theming in #48. The only `Sidebar.tsx` change is the new nav item.
- Checks that must pass before every commit: `npm run -s typecheck`, `npm run -s lint`, `npm test -- --run`.

## Review Focus

1. **Duplicate names typed differently** ("tk max " vs "TK MAX") on Add or Rename → the friendly duplicate message, never a raw Postgres error. Test: Task 2 (`brandNameError`), Task 6 (dialog shows message).
2. **Excel rows with a blank brand or "untitled campaign"** → skipped and counted, never inserted as a brand. Test: Task 7 (`parseImportRow`).
3. **Clearing a title inline** (tracker cell or detail modal) → rejected with `Title is required`, the old title stays; no blank title reaches the database. Test: Task 8.
4. **Creator role** → Brands page read-only (no Add, no edit dialog), `BrandSelect` has no "+ Add". Test: Task 5 and Task 6.
5. **Merging a brand with 0 campaigns, or into itself** → 0 moved and source deleted; self-merge impossible in the UI (target picker excludes the source) and refused in SQL. Test: Task 1 checks, Task 6.

---

### Task 1: Database migration `056_brand_directory.sql` (dry run only)

**Files:**
- Create: `supabase/migrations/056_brand_directory.sql`
- Create: `supabase/tests/056_brand_directory_checks.sql`
- Modify: `src/integrations/supabase/types.ts` (hand-edit now; regenerated in Task 9)

**Interfaces:**
- Produces (SQL):
  - Table `public.brands(id uuid pk, agency_id uuid not null, name text not null, contact_name text, contact_title text, email text, phone text, created_by uuid, created_at timestamptz, updated_at timestamptz)`; unique index `brands_agency_name_unique` on `(agency_id, lower(btrim(name)))`.
  - `public.campaigns.brand_id uuid null references brands(id) on delete restrict`, `public.campaigns.title text not null check (btrim(title) <> '')`.
  - `public.merge_brands(p_source uuid, p_target uuid) returns integer` (campaigns moved).
- Produces (TS, in `types.ts`): `Database['public']['Tables']['brands']` Row/Insert/Update; `campaigns` Row/Insert/Update gain `brand_id: string | null` and `title: string` (Insert/Update: `title?: string`); `Functions.merge_brands: { Args: { p_source: string; p_target: string }; Returns: number }`.

- [ ] **Step 1: Write the checks file `supabase/tests/056_brand_directory_checks.sql`**

A sequence of statements meant to run *after* the migration inside one transaction that is rolled back. Use the setup pattern from the #52 dry runs: `select set_config('search_path','auth,public',true)`, insert two `auth.users` rows with `raw_user_meta_data = '{"agency_name":"DRYRUN A <ts>"}'` and `'{"agency_name":"DRYRUN B <ts>"}'` (the existing triggers create profile, agency and admin membership), plus a third user invited to agency A as `creator` (insert into `agency_invitations` first). Act as a user with `set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub', <uid>, 'role','authenticated')::text, true);` and `reset role` between users. Each check is a `DO` block that `RAISE EXCEPTION 'CHECK FAILED: <name>'` on failure. The checks:

  1. `backfill_linked`: `select count(*) from campaigns where brand_id is null and lower(btrim(brand)) <> 'untitled campaign' and btrim(brand) <> ''` = 0.
  2. `backfill_titles`: `select count(*) from campaigns where title is null or btrim(title) = ''` = 0.
  3. `backfill_case_merge`: for agency "Aquarius Creative Test", `select count(*) from brands where lower(btrim(name)) = 'jd sports'` = 1 and both former "JD sports"/"JD Sports" campaigns share its id.
  4. `text_creates_brand`: as agency A admin, insert a campaign with `brand = '  Kelp & Co. '`, no `brand_id`, no `title` → a brand `Kelp & Co.` exists for A, the campaign is linked, `title = 'Kelp & Co.'`.
  5. `text_matches_case_insensitive`: insert another with `brand = 'KELP & CO.'` → same `brand_id`, brand count for A unchanged.
  6. `placeholder_not_brand`: insert with `brand = 'untitled campaign'` → no brand with that name exists; `brand_id` is null.
  7. `old_client_text_edit_moves`: `update campaigns set brand = 'Velvet Root' where id = <check 4 id>` → campaign now linked to a (new) brand "Velvet Root"; brand "Kelp & Co." still exists and is not renamed.
  8. `rename_propagates`: `update brands set name = 'Kelp and Co' where ...` → every campaign with that `brand_id` has `brand = 'Kelp and Co'`.
  9. `cross_agency_rejected`: inserting a campaign in A with B's `brand_id` raises `Brand belongs to another agency`.
  10. `delete_used_blocked`: `delete from brands where id = <used brand>` raises (foreign key).
  11. `creator_cannot_write`: as the creator user, `insert into brands(agency_id,name)` affects 0 rows / raises RLS; `select` from brands returns A's brands only.
  12. `isolation`: as B admin, `select count(*) from brands where agency_id = <A>` = 0.
  13. `merge_moves_and_deletes`: as A admin, `select merge_brands(<velvet>, <kelp>)` returns 1; velvet brand gone; campaign now `brand = 'Kelp and Co'`.
  14. `merge_copies_empty_contacts`: give the source `phone = '083 000'` and the target `phone = null` before merging → target's phone = `'083 000'`; a target field already set is unchanged.
  15. `merge_empty_source`: merging a brand with 0 campaigns returns 0 and deletes it.
  16. `merge_refusals`: `merge_brands(x, x)` raises; as creator raises; with a source from agency B raises.
  17. `schemas_have_title`: every `agency_column_schemas` row has exactly one element with `key = 'title'` at `order = 0`, `required = true`, `active = true`, and its `brand` element has `type = 'brand'`; `default_campaign_columns()` has the same.

  End with `select 'ALL CHECKS PASSED' as result;`.

- [ ] **Step 2: Run the checks against production without the migration to see them fail**

Send `BEGIN;` + checks file + `ROLLBACK;` as one query. Expected: an error (e.g. `relation "brands" does not exist`). If the endpoint rejects `BEGIN`/`ROLLBACK`, wrap instead: put everything inside one `DO $$ ... $$` using `EXECUTE` for DDL and end with `RAISE EXCEPTION 'DRYRUN OK'`, treating that message as success.

- [ ] **Step 3: Write `supabase/migrations/056_brand_directory.sql`**

Follow spec § Data model and § Migration in that order. Pinned names: trigger function `public.sync_campaign_brand()` with trigger `campaigns_sync_brand` `BEFORE INSERT OR UPDATE OF brand_id, brand, title ON public.campaigns` (the name sorts after `campaigns_set_agency`, which fills `agency_id`); function `public.propagate_brand_rename()` with trigger `brands_propagate_rename` `AFTER UPDATE OF name ON public.brands`; `brands_set_updated_at` using the existing `public.handle_updated_at()`. Policies named `Brands select`, `Brands insert`, `Brands update`, `Brands delete`, `Platform admins can read all brands`. `merge_brands` `GRANT EXECUTE ... TO authenticated` and `REVOKE ... FROM PUBLIC`. `title` is added nullable, backfilled, then constrained.

The backfill choice of display name is not determined by the spec's wording alone; use:

```sql
INSERT INTO public.brands (agency_id, name)
SELECT DISTINCT ON (agency_id, lower(btrim(brand)))
       agency_id, btrim(brand)
FROM (
  SELECT agency_id, brand,
         count(*) OVER (PARTITION BY agency_id, lower(btrim(brand)), btrim(brand)) AS spelling_uses,
         created_at
  FROM public.campaigns
  WHERE agency_id IS NOT NULL
    AND btrim(brand) <> ''
    AND lower(btrim(brand)) <> 'untitled campaign'
) c
ORDER BY agency_id, lower(btrim(brand)), spelling_uses DESC, created_at DESC;
```

Set `title = brand` **before** rewriting `brand` to the chosen spelling. Column-schema update: for every `agency_column_schemas` row, prepend the title element (spec § Migration step 7) and set the `brand` element's `type` to `"brand"`, using `jsonb_agg` over `jsonb_array_elements`. Recreate `public.default_campaign_columns()` with the same two changes (copy its current body from `pg_get_functiondef`).

- [ ] **Step 4: Dry-run migration + checks**

Send `BEGIN;` + migration + checks + `ROLLBACK;`. Expected: `ALL CHECKS PASSED` (or `DRYRUN OK` with the DO-block fallback). Fix and repeat until it passes. Then confirm nothing persisted: `select to_regclass('public.brands')` → null.

- [ ] **Step 5: Hand-edit `src/integrations/supabase/types.ts`** to the TS shapes in this task's Interfaces block. Run `npm run -s typecheck`. Expected: only errors in files later tasks change (likely none yet, since `title` is optional on Insert).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/056_brand_directory.sql supabase/tests/056_brand_directory_checks.sql src/integrations/supabase/types.ts
git commit -m "feat(#58): brands table, campaign title and brand link (migration 056)"
```

---

### Task 2: Brand helpers `src/lib/brands.ts`

**Files:**
- Create: `src/lib/brands.ts`
- Test: `src/lib/brands.test.ts`

**Interfaces:**
- Produces:
  - `normalizeBrandName(name: string): string` — `name.trim().toLowerCase()`.
  - `isPlaceholderBrand(name: string | null | undefined): boolean` — true for blank or `untitled campaign` (any case, surrounding spaces).
  - `brandNameTakenMessage(name: string): string` — `A brand called "<trimmed name>" already exists.`
  - `brandNameError(error: unknown, name: string): string` — the taken message when `code === "23505"` or the message contains `brands_agency_name_unique`; otherwise `errorMessage(error)` from `src/lib/errors.ts`.
  - `campaignsCountLabel(n: number): string` — `1 campaign` / `<n> campaigns`.
  - `liveCampaignLabel(title: string, creatorName: string | null): string` — `<title> · <creatorName>`, or just `<title>` when no creator.

- [ ] **Step 1: Write failing tests** in `src/lib/brands.test.ts`:
  - `normalizeBrandName("  TK Max ")` → `"tk max"`.
  - `isPlaceholderBrand(" Untitled campaign ")`, `isPlaceholderBrand("")`, `isPlaceholderBrand(null)` → true; `isPlaceholderBrand("Untitled Co")` → false.
  - `brandNameError({ code: "23505", message: "x" }, " TK MAX ")` → `A brand called "TK MAX" already exists.`; `brandNameError(new Error('duplicate key value violates unique constraint "brands_agency_name_unique"'), "Zara")` → `A brand called "Zara" already exists.`; `brandNameError(new Error("permission denied"), "Zara")` → `"permission denied"`.
  - `campaignsCountLabel(1)` → `"1 campaign"`, `campaignsCountLabel(3)` → `"3 campaigns"`.
  - `liveCampaignLabel("TK MAX Christmas 26", "Lauren Arthurs")` → `"TK MAX Christmas 26 · Lauren Arthurs"`; with `null` → `"TK MAX Christmas 26"`.
- [ ] **Step 2: Run** `npm test -- --run src/lib/brands.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the functions above.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(#58): brand name helpers`.

---

### Task 3: Data hooks `src/hooks/useBrands.tsx`

**Files:**
- Create: `src/hooks/useBrands.tsx`
- Test: `src/hooks/useBrands.test.tsx`

**Interfaces:**
- Consumes: Task 1 types; `useAgencyId()` (same import `useCampaigns.tsx` uses); `supabase` client.
- Produces:
  - `type Brand = Database['public']['Tables']['brands']['Row']`
  - `type BrandLiveCampaign = { id: string; title: string; creatorId: string | null; creatorName: string | null }`
  - `type BrandWithUsage = Brand & { campaignCount: number; liveCampaigns: BrandLiveCampaign[] }`
  - `useBrands(): UseQueryResult<BrandWithUsage[]>` — key `['brands', agencyId]`; one query `from('brands').select('*, campaigns(id, title, campaign_status, creator_id, creators(name))').eq('agency_id', agencyId).order('name')`; `campaignCount` = all linked campaigns, `liveCampaigns` = those with `campaign_status === 'active'`.
  - `useCreateBrand(): UseMutationResult<Brand, Error, { name: string; contact_name?: string | null; contact_title?: string | null; email?: string | null; phone?: string | null }>` — trims name, sets `agency_id`; invalidates `['brands']`.
  - `useUpdateBrand(): UseMutationResult<Brand, Error, { id: string } & Partial<same fields>>` — invalidates `['brands']` and `['campaigns']`.
  - `useDeleteBrand(): UseMutationResult<void, Error, string>` — invalidates `['brands']`.
  - `useMergeBrands(): UseMutationResult<number, Error, { sourceId: string; targetId: string }>` — `supabase.rpc('merge_brands', { p_source, p_target })`; invalidates `['brands']` and `['campaigns']`.

- [ ] **Step 1: Write failing tests** in `src/hooks/useBrands.test.tsx`, following `src/hooks/usePlatformAdmin.test.tsx` (same `supabaseMock`, `vi.mock`, `setup()` with spied `invalidateQueries`). Table-driven:
  - `useCreateBrand` with `{ name: "Zara" }` invalidates `[["brands"]]`.
  - `useUpdateBrand` with `{ id: "b1", name: "Zara" }` invalidates `[["brands"], ["campaigns"]]`.
  - `useDeleteBrand` with `"b1"` invalidates `[["brands"]]`.
  - `useMergeBrands` with `{ sourceId: "b1", targetId: "b2" }` invalidates `[["brands"], ["campaigns"]]` and calls `supabaseMock.client.rpc` with `("merge_brands", { p_source: "b1", p_target: "b2" })`.
  - Failure: `supabaseMock.setResult("brands", { error: { message: "denied" } })` → `useCreateBrand` rejects and invalidates nothing.
  - `useCreateBrand` with `{ name: "  Zara  " }` sends `name: "Zara"` (inspect the recorded insert call).
- [ ] **Step 2: Run** `npm test -- --run src/hooks/useBrands.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the hooks. If `supabaseMock` lacks something needed (e.g. `rpc` result per name), extend `src/test/supabaseMock.ts` minimally.
- [ ] **Step 4: Run** the test. Expected: PASS. Run the full `npm test -- --run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(#58): brand data hooks`.

---

### Task 4: Column schema support for Title and Brand

**Files:**
- Modify: `src/hooks/useColumnSchemas.tsx` (`ColumnType`, `SYSTEM_COLUMN_KEYS`, `DEFAULT_COLUMNS`)
- Modify: `src/components/agency-settings/ColumnSchemaEditor.tsx` (`TYPE_LABELS`, type picker, active switch)
- Test: `src/hooks/useColumnSchemas.test.ts`

**Interfaces:**
- Produces: `ColumnType` includes `'brand'`; `SYSTEM_COLUMN_KEYS` includes `'title'`; `DEFAULT_COLUMNS[0]` is `{ key: 'title', label: 'Title', type: 'text', order: 0, active: true, required: true, width: 'normal' }` and the `brand` entry has `type: 'brand'`; exported `ALWAYS_ACTIVE_COLUMN_KEYS = new Set(['title'])`.

- [ ] **Step 1: Write failing tests**: `DEFAULT_COLUMNS[0].key === "title"` and is required; the `brand` default has `type === "brand"`; `SYSTEM_COLUMN_KEYS.has("title")`; `ALWAYS_ACTIVE_COLUMN_KEYS.has("title")`.
- [ ] **Step 2: Run** `npm test -- --run src/hooks/useColumnSchemas.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In the editor: `TYPE_LABELS.brand = "Brand list"`; the type picker for custom columns lists every type except `brand`; the Active switch is disabled for keys in `ALWAYS_ACTIVE_COLUMN_KEYS`.
- [ ] **Step 4: Run** the test, then typecheck. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat(#58): Title system column and Brand column type`.

---

### Task 5: `BrandSelect` picker

**Files:**
- Create: `src/components/brands/BrandSelect.tsx`
- Test: `src/components/brands/BrandSelect.test.tsx`

**Interfaces:**
- Consumes: `useBrands`, `useCreateBrand` (Task 3); `normalizeBrandName`, `brandNameError` (Task 2).
- Produces: `BrandSelect(props: { value: string | null; onChange: (brandId: string, brandName: string) => void; canCreate: boolean; compact?: boolean; placeholder?: string; disabled?: boolean })`. shadcn `Popover` + `Command`; search placeholder `Search brands`; trigger shows the selected brand's name or `placeholder` (default `Select brand`); `compact` renders a borderless trigger sized for a table cell.

- [ ] **Step 1: Write failing tests** (mock `@/hooks/useBrands` to return brands `Boots`, `Brown Thomas`, `Zara`):
  - Typing `bro` shows only `Brown Thomas`.
  - With `canCreate`, typing `Lidl` shows `+ Add "Lidl"`; clicking it calls the create mutation with `{ name: "Lidl" }` and then `onChange(newId, "Lidl")`.
  - Typing `zara` (exact match ignoring case) shows no `+ Add` option.
  - With `canCreate={false}`, typing `Lidl` shows no `+ Add` option.
  - Selecting `Zara` calls `onChange("<zara id>", "Zara")`.
- [ ] **Step 2: Run** `npm test -- --run src/components/brands/BrandSelect.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** On create failure, `toast.error(brandNameError(err, typed))`.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `feat(#58): searchable brand picker`.

---

### Task 6: Brands page, dialogs, route and sidebar item

**Files:**
- Create: `src/pages/Brands.tsx`
- Create: `src/components/brands/BrandDialog.tsx` (add/edit/delete)
- Create: `src/components/brands/MergeBrandDialog.tsx`
- Modify: `src/App.tsx` (route `/brands` in both route blocks that list `/creators`, wrapped exactly like `/creators`)
- Modify: `src/components/layout/Sidebar.tsx` (item `{ icon: Tag, label: "Brands", path: "/brands" }` between Campaign Tracker and Creators)
- Test: `src/pages/Brands.test.tsx`

**Interfaces:**
- Consumes: Task 3 hooks and types; Task 2 `brandNameError`, `campaignsCountLabel`, `liveCampaignLabel`; current role from the same hook the tracker uses for `isCreatorRole`.
- Produces: `BrandDialog(props: { open: boolean; onOpenChange: (o: boolean) => void; brand: BrandWithUsage | null; onMerge: (brand: BrandWithUsage) => void })` — `brand === null` means Add. `MergeBrandDialog(props: { open: boolean; onOpenChange: (o: boolean) => void; source: BrandWithUsage | null; brands: BrandWithUsage[] })`.

Page layout, columns, live-campaign chips and copy follow spec § Brands page and Global Constraints. Live-campaign chips navigate to `/campaign-tracker` with state `{ campaignId, creatorId }` (the tracker's existing `TrackerNavigationState`). Email is validated only when non-empty (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, message `Enter a valid email`).

- [ ] **Step 1: Write failing tests** (mock `useBrands` with: `Lumière Skin` with contact Aoife Byrne / Marketing Manager and one live campaign `TK MAX Christmas 26` by `Lauren Arthurs`, `campaignCount: 2`; `Kelp & Co.` with no campaigns):
  - Renders heading `Brands`, both brand rows, `Marketing Manager`, the chip text `TK MAX Christmas 26 · Lauren Arthurs`, and `No live campaigns` for Kelp.
  - Admin sees `+ Add brand`; clicking a row opens the edit dialog with `Delete brand` disabled for Lumière and the text `Used by 2 campaigns. Use Merge into… to move them to another brand.`; `Delete brand` enabled for Kelp.
  - Add dialog: create mutation rejecting with `{ code: "23505" }` for name `tk max` shows `A brand called "tk max" already exists.`
  - Merge dialog for Lumière: target list does not include `Lumière Skin`; choosing `Kelp & Co.` shows `Move 2 campaigns from Lumière Skin to Kelp & Co. and delete Lumière Skin? This can't be undone.`; confirming calls the merge mutation with `{ sourceId: lumière id, targetId: kelp id }`.
  - Creator role: no `+ Add brand`; clicking a row opens nothing.
  - Empty list shows the empty-directory copy.
- [ ] **Step 2: Run** `npm test -- --run src/pages/Brands.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** page, dialogs, route, sidebar item.
- [ ] **Step 4: Run** the test, full suite, typecheck, lint. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(#58): Brands page with add, edit, delete and merge`.

---

### Task 7: Campaign data layer and "campaign name" readers

**Files:**
- Modify: `src/hooks/useCampaigns.tsx` (create/update inputs gain `title?: string; brand_id?: string | null`; `RecentCampaign` and `CampaignEvent` gain `title`; selects include `title`; event titles and notification messages use title)
- Modify: `src/data/campaignTrackerData.ts` (`CampaignData` gains `title: string; brandId: string | null`)
- Modify: `src/pages/CampaignTracker.tsx` (mapping `title: campaign.title`, `brandId: campaign.brand_id`; search matches title too)
- Modify: `src/components/dashboard/RecentCampaigns.tsx`, `src/components/dashboard/UpcomingEventsCalendar.tsx`, `src/components/layout/GlobalSearch.tsx`, `src/components/campaign-tracker/ShareContentDialog.tsx`
- Create: `src/lib/campaignImport.ts`; Test: `src/lib/campaignImport.test.ts`

**Interfaces:**
- Produces: `parseImportRow(row: Record<string, unknown>, activeColumns: ColumnDefinition[]): { kind: "insert"; values: CampaignInsertInput } | { kind: "skip"; reason: "no brand" }` where `CampaignInsertInput` is the input type of `useCreateCampaign` minus `creator_id`. Moves the field mapping now inline in `CampaignTracker.tsx`'s import handler into this pure function, adding `title` (`Title`/`title`, default = the brand text) and sending brand as text (no `brand_id`; the trigger links it). Also `IMPORT_TEMPLATE_HEADERS` gains `Title` first.

Reader changes (spec § "Where the title replaces the brand"): calendar `"<title> (Launch|Live)"`; notification `Campaign "<title>" has been created…`/`updated`; Recent Campaigns shows title, brand as secondary text; Global Search matches title or brand, shows title with brand underneath; Share email subject `<title> Campaign Content: …` and body names the title.

- [ ] **Step 1: Write failing tests** for `parseImportRow`:
  - `{ Brand: "Zara", Title: "Zara Spring" }` → insert with `brand: "Zara"`, `title: "Zara Spring"`.
  - `{ Brand: "Zara" }` → `title: "Zara"`.
  - `{ Brand: "  " }`, `{}` and `{ Brand: "untitled campaign" }` → `{ kind: "skip", reason: "no brand" }`.
  - Existing mappings preserved: `{ Brand: "Zara", "AG Price": "100", Currency: "EUR", Status: "Active" }` → `ag_price: 100`, `currency: "EUR"`, `campaign_status: "active"`.
- [ ] **Step 2: Run** `npm test -- --run src/lib/campaignImport.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `parseImportRow`; switch the import handler to it, counting skips and ending with `toast.success("Imported <n> campaigns from Excel")` plus, when skips > 0, `toast.warning("<N> rows skipped: no brand")`. Add `Title` to the template download. Make the reader changes. Update existing tests that assert old text (`useCampaigns.test.tsx`).
- [ ] **Step 4: Run** full suite, typecheck, lint. Expected: PASS.
- [ ] **Step 5: Commit** `feat(#58): campaign titles in data layer, displays and Excel import`.

---

### Task 8: Brand and title editing in Create, tracker cells and detail modal

**Files:**
- Modify: `src/components/campaign-tracker/CreateCampaignDialog.tsx`
- Modify: `src/pages/CampaignTracker.tsx` (`case "brand"`, new `case "title"`, `updateCampaign`, `addNewRow`)
- Modify: `src/components/campaign-tracker/CampaignDetailModal.tsx`
- Test: `src/components/campaign-tracker/CreateCampaignDialog.test.tsx`
- Create: `src/lib/campaignTitle.ts`; Test: `src/lib/campaignTitle.test.ts`

**Interfaces:**
- Consumes: `BrandSelect` (Task 5), `ColumnType 'brand'` and the `title` column (Task 4), `useCreateCampaign`/`useUpdateCampaign` inputs (Task 7).
- Produces: `validateCampaignTitle(value: string | null | undefined): string | null` — returns `"Title is required"` for blank, else `null`.

Behaviour:
- Create dialog: `renderField` renders `BrandSelect` (with `canCreate`) for `col.type === "brand"`; the Brand field is shown even if the schema marks it inactive. Submit requires title then brand (`Title is required`, `Brand is required`, in that order) and sends `title` (trimmed) and `brand_id`.
- Tracker: `case "brand"` → `BrandSelect compact` (read-only text for creators) calling `updateCampaign(id, "brandId", brandId)` which writes `brand_id`; `case "title"` → `EditableCell`, and `updateCampaign(id, "title", v)` returns early with `toast.error` when `validateCampaignTitle(v)` is non-null (the cell keeps the old value).
- `addNewRow` no longer inserts; it opens `CreateCampaignDialog` with `preselectedCreatorId = selectedCreator.id`.
- Detail modal: Title input + `BrandSelect`; heading shows title with brand as subtitle; save validates with `validateCampaignTitle` and requires a brand.

- [ ] **Step 1: Write failing tests**:
  - `validateCampaignTitle("  ")` → `"Title is required"`; `validateCampaignTitle("TK MAX Christmas 26")` → `null`.
  - Create dialog (mock `BrandSelect` to a button that calls `onChange("b1","Zara")`, columns = `DEFAULT_COLUMNS`): submitting empty shows `Title is required`; with title but no brand shows `Brand is required`; with both calls the create mutation with `expect.objectContaining({ title: "Zara Spring", brand_id: "b1" })` and does not send a typed `brand` text.
- [ ] **Step 2: Run** `npm test -- --run src/lib/campaignTitle.test.ts src/components/campaign-tracker/CreateCampaignDialog.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the behaviour above.
- [ ] **Step 4: Run** full suite, typecheck, lint, `npm run -s build`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(#58): pick brands from the list and edit campaign titles`.

---

### Task 9: Apply to production, end-to-end test, PR

**Files:**
- Modify: `src/integrations/supabase/types.ts` (regenerated)
- Scratch (not committed): Playwright script in the session scratchpad `e2e/` folder (playwright@1.58.2, `CHROME_EXE` headless shell, dev server `npx vite --port 8080 --strictPort`), modelled on `pr-delete-viewall.mjs`.

- [ ] **Step 1: Ask Eduardo for the go-ahead to apply 056 to production.** Do not continue without it.
- [ ] **Step 2: Apply** the migration via the Management API, then `insert into supabase_migrations.schema_migrations(version, name) values ('056', 'brand_directory')`. Re-run the checks file inside `BEGIN … ROLLBACK`. Expected: `ALL CHECKS PASSED`. Report brand counts per agency (expect ~20 for Aquarius Creative Test, 1 for National Beauty) and `select count(*) from campaigns where brand_id is null` (expect 0).
- [ ] **Step 3: Regenerate types**: `SUPABASE_ACCESS_TOKEN=<token> npx supabase gen types typescript --project-id khabdorhychqjwhysbvg > src/integrations/supabase/types.ts`. Run typecheck. Expected: 0 errors; diff vs the hand edit is formatting only.
- [ ] **Step 4: E2E** with a temporary agency (admin + talent manager + creator created via the admin API, one creator record), asserting:
  1. Sidebar order: Dashboard, Campaign Tracker, Brands, Creators.
  2. Admin adds brand `Lumière Skin` with contact details → row shows them.
  3. Adding `lumière skin` again shows the duplicate message.
  4. Create Campaign: empty submit → `Title is required`; title `Lumière Winter Glow`, brand picked → row appears with that title and brand.
  5. Create Campaign with `+ Add "Kelp & Co."` → brand created and selected.
  6. Inline brand change to Kelp → Brands page counts update.
  7. Set status Active → Lumière/Kelp row shows `<title> · <creator>` chip; clicking it opens the tracker on that campaign.
  8. Rename `Kelp & Co.` → tracker shows the new name.
  9. Merge Lumière into Kelp → campaigns move, Lumière gone, toast `Merged: …`.
  10. Excel import of a file with rows `{Brand: "Velvet Root", Title: "VR Party"}` and `{Brand: ""}` → `Velvet Root` exists, toast `1 rows skipped: no brand`.
  11. Creator sees Brands read-only (no Add, row click does nothing).
  12. Cleanup: delete agency and users; verify no leftovers.
  Save screenshots of the Brands page and Create Campaign dialog.
- [ ] **Step 5: Commit types, push, open PR** titled `feat(#58): Brand Directory and campaign titles` with `Closes #58`, a summary of what changed, the production steps already done, test results, screenshots. Do not merge.
- [ ] **Step 6: Wait for CI** (`gh pr checks --watch`). Expected: `CI checks` pass.
