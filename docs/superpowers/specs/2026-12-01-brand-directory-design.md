# Brand Directory and Campaign Titles — Design (#58)

**Date:** 2026-12-01
**Status:** Ready for approval (builder check done)
**Origin:** GitHub issue #58 (raised by LA Edit on behalf of an agency), plus decisions from the design conversation with Eduardo on 2026-12-01.

## Why

An agency asked for a **Brand Directory**: one place that holds every brand the agency works with, with a contact at each brand. Today the brand on a campaign is free text, so the same brand gets typed several ways (production data has "JD sports" / "JD Sports" and "Tk max" / "TK MAX"). Choosing the brand from a list keeps names consistent, which the issue calls out as the basis for **future reporting by brand**.

Because the brand is currently also the campaign's only name, the brand field can't become a picked value without giving campaigns a name of their own. Eduardo decided each campaign gets its **own title**, e.g. "TK MAX Christmas 26".

## Goals

1. A **Brands** page, in the sidebar between **Campaign Tracker** and **Creators**, listing the agency's brands with contact details and live campaigns, with **Add brand** and edit.
2. Every place a campaign's brand is set picks it **from that list** (searchable dropdown), never free text.
3. Campaigns get a **title**, shown wherever the brand currently stands in as the campaign's name.
4. Existing data moves over with nothing lost: each agency's existing brand texts become brand records, and every campaign is linked.
5. Campaigns are linked to brand **records**, so a later report can group by brand regardless of spelling.

## Non-goals

- Several creators on one campaign. A campaign stays one creator, one row. (Eduardo: not requested; don't propose it.)
- Reports or analytics by brand. This work only makes them possible.
- Brand logos, notes, multiple contacts per brand, or brand-level documents.
- Automatically merging near-duplicate names that differ by more than letter case and surrounding spaces (e.g. "Space n k" vs "Space NK"). People combine those with **Merge into…** on the Brands page.

## Anti-goals (would be a failure even if it works)

- Any existing campaign ending up with a blank or "Untitled" brand or title after the migration.
- A brand called "Untitled Campaign" appearing in anyone's directory.
- An Excel import failing or dropping rows because a brand isn't in the list yet.
- One agency seeing or picking another agency's brands.

## Decisions (made with Eduardo)

| Topic | Decision |
|---|---|
| Campaign naming | Campaign gets its own **title** (e.g. "TK MAX Christmas 26"). |
| Creators per campaign | Unchanged: one creator per campaign. |
| Excel import, unknown brand | **Create the brand automatically**, matching existing brands ignoring case and surrounding spaces. |
| Duplicate brands | **Merge into…** on the Brands page, in this PR: pick the brand to keep; all campaigns move to it and the duplicate is deleted, in one step. |
| Storage approach | **A** — campaign links to its brand record (`brand_id`) **and** keeps a copy of the brand name in `campaigns.brand`, kept in sync by the database. |

## Approaches considered

- **A. Link + kept-in-sync copy of the name (chosen).** `campaigns.brand_id` references the brand; `campaigns.brand` keeps holding the name and is maintained by database triggers. Reporting groups by `brand_id`; every screen that reads `campaign.brand` today (calendar, notifications, global search, Recent Campaigns, share-content email, Excel template) keeps working unchanged, so change is limited to where a brand is chosen plus the new page. Trade-off: the name exists twice; the link is authoritative and the copy is derived.
- **B. Link only, drop the text column.** Single source of truth, but every reader (~10 screens/hooks) must join `brands`, and an older open browser tab sending `brand` text would break. More change and risk for no visible difference.
- **C. Keep free text, fill it from a list.** Smallest change, but renaming a brand wouldn't reach its campaigns and reporting would still group by spelling, which defeats the purpose. Rejected.

## Data model

### New table `public.brands`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK, default `gen_random_uuid()` | |
| `agency_id` | uuid NOT NULL → `agencies(id)` ON DELETE CASCADE | |
| `name` | text NOT NULL | trimmed; non-empty (CHECK `btrim(name) <> ''`) |
| `contact_name` | text NULL | |
| `contact_title` | text NULL | job title, e.g. "Marketing Manager" |
| `email` | text NULL | |
| `phone` | text NULL | free text (Irish and UK formats both appear) |
| `created_by` | uuid NULL → `profiles(id)` ON DELETE SET NULL | |
| `created_at`, `updated_at` | timestamptz default now() | `updated_at` maintained by the project's existing updated-at trigger pattern if one exists, otherwise a small trigger |

- Unique index `brands_agency_name_unique` on `(agency_id, lower(btrim(name)))`: one brand per name per agency, ignoring case and surrounding spaces.
- Index on `agency_id`.

**Access (RLS), mirroring campaigns:**
- SELECT: `agency_id = current_agency_id()` (all roles, including Creator, who can view the directory), plus platform admins can read all (same as campaigns).
- INSERT / UPDATE / DELETE: `agency_id = current_agency_id() AND current_user_agency_role() <> 'creator'`, with UPDATE's CHECK also pinning `agency_id = current_agency_id()`.

### Changes to `public.campaigns`

- `brand_id uuid NULL → brands(id) ON DELETE RESTRICT`, indexed. Deleting a brand that campaigns use is blocked by the database.
- `title text NULL` initially; see migration. After backfill, `NOT NULL` with CHECK `btrim(title) <> ''`.
- `brand` (text, NOT NULL) stays, now derived.

### Sync rules (triggers)

1. **Campaign insert/update** (BEFORE INSERT OR UPDATE OF `brand_id`, `brand` on campaigns), `SECURITY DEFINER`, `search_path = public`:
   - **Text changed, link didn't** (UPDATE where `NEW.brand IS DISTINCT FROM OLD.brand` and `NEW.brand_id IS NOT DISTINCT FROM OLD.brand_id`; this is an older client editing the brand cell): treat the text as the new brand: find or create it as below and **move the campaign** to it. It never renames the linked brand, and the edit is never silently undone. *(Builder's call, confirmed in review.)*
   - If `brand_id` is set (otherwise): set `NEW.brand` to that brand's name. The brand must belong to `NEW.agency_id`; otherwise raise `Brand belongs to another agency`.
   - If `brand_id` is NULL and `brand` text is non-empty (an older client, or any writer that only sends text): find the agency's brand by `lower(btrim(name))`, **creating it if missing**, and set `NEW.brand_id`. This is what makes old browser tabs and the Excel import safe without extra client code, and is the same "create automatically" rule Eduardo chose for import.
   - Find-or-create **never** creates a brand from blank text or the placeholder `Untitled Campaign` (case-insensitive); such rows keep `brand_id` NULL.
   - `agency_id` is set by the existing `campaigns_set_agency` BEFORE INSERT trigger; name this trigger so it fires after that one (BEFORE triggers fire in name order).
   - If neither is set, raise `A campaign needs a brand`.
   - If `title` is NULL or blank on INSERT, default it to the brand name (keeps older clients working; the new UI always sends a title).
2. **Brand rename** (AFTER UPDATE OF `name` on brands): `UPDATE campaigns SET brand = NEW.name WHERE brand_id = NEW.id`.

### Migration `056_brand_directory.sql` (backfill)

1. Create `brands`, policies, indexes.
2. For each agency, insert one brand per distinct `lower(btrim(campaigns.brand))`, using the most common original spelling as the name (tie → most recent campaign's spelling). Skip blank and the placeholder `Untitled Campaign` (case-insensitive).
3. Set `campaigns.brand_id` by matching `(agency_id, lower(btrim(brand)))`; then set `campaigns.brand` to the brand's chosen name so spellings line up.
4. Set `campaigns.title = brand` (the original text, before step 3's normalisation, so a campaign titled "JD sports" keeps its exact wording) for every campaign; for any `Untitled Campaign` rows, title stays "Untitled Campaign" and brand stays unlinked (see below).
5. Add `NOT NULL` / CHECK on `title`; add triggers.
6. **Campaigns with no usable brand** (blank or "Untitled Campaign"): leave `brand_id` NULL. Production currently has none, but the migration must not fail if some exist. The tracker shows these with an empty Brand dropdown so someone can pick one. Because `brand_id` stays nullable at the database level for this reason, the "must have a brand" rule is enforced by the trigger on insert and by the UI on edit.
7. Add `title` as a system column to **every** row in `agency_column_schemas` (all versions, all agencies): `{"key":"title","label":"Title","type":"text","order":0,"active":true,"required":true,"width":"normal"}`, inserted first. Change the existing `brand` column's `type` from `"text"` to `"brand"` in every schema. If a schema already has a `title` key (custom field collision), rename the custom one's label to "Title (custom)" and keep its key; verify none exist first.
8. Merge function `public.merge_brands(p_source uuid, p_target uuid)`, `SECURITY DEFINER`, `search_path = public`:
   - Caller must be in the agency that owns **both** brands and not a Creator (`current_user_agency_role() <> 'creator'`); source ≠ target; otherwise raise a clear error.
   - `UPDATE campaigns SET brand_id = p_target WHERE brand_id = p_source` (the sync trigger rewrites `brand` to the target's name), then `DELETE FROM brands WHERE id = p_source`. One transaction.
   - The kept brand's contact details are unchanged; if the kept brand has an empty contact field and the merged one has it filled, copy it over (so merging doesn't lose a contact). *(My call.)*
   - Returns the number of campaigns moved. `GRANT EXECUTE` to `authenticated` only.
9. Update `public.default_campaign_columns()` (migration 022, used again in 042), which seeds the column setup for new agencies, to include the Title column first and Brand with type `"brand"`.
10. Record the migration in `supabase_migrations.schema_migrations`; regenerate `src/integrations/supabase/types.ts`.

Production numbers to expect: 30 campaigns over 2 agencies; Aquarius Creative Test → about 20 brands, National Beauty → 1.

## Front end

### Sidebar and route
- `src/components/layout/Sidebar.tsx`: add `{ icon: Tag, label: "Brands", path: "/brands" }` between Campaign Tracker and Creators. Visible to every agency role (not to platform-admin-only accounts, same as the other agency items).
- Route `/brands` in `src/App.tsx`, wrapped like `/creators` (agency route + dashboard layout).

### Brands page (`src/pages/Brands.tsx`)
Layout follows the issue's mockup:

```
Brands
┌ Brand directory ─────────────────────────────── [+ Add brand] ┐
│ BRAND        CONTACT            EMAIL          PHONE   LIVE CAMPAIGNS                │
│ Lumière Skin Aoife Byrne        aoife@…        087…    [TK MAX Christmas 26 · Lauren] │
│              Marketing Manager                                                       │
│ Kelp & Co.   Darragh Ryan       darragh@…      083…    No live campaigns             │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

- Columns: **Brand**, **Contact** (name, job title underneath in muted text), **Email** (mailto link), **Phone**, **Live campaigns**.
- **Live campaign** = a campaign of that brand whose `campaign_status = 'active'`. Each shows as a chip: `<title> · <creator name>`. Chips link to the Campaign Tracker for that creator, opening that campaign (reuse the tracker's existing deep-link/search behaviour if there is one; otherwise just navigate to the tracker with that creator selected).
- Search box over brand name and contact name. Sorted by brand name.
- **Add brand** / clicking a row opens a dialog: Brand name (required), Contact name, Job title, Email (validated as an email if filled), Phone. Duplicate name → "A brand called X already exists." (catch 23505 / `brands_agency_name_unique`).
- **Delete brand** in the edit dialog. If campaigns use it, the button is disabled with "Used by N campaigns. Use Merge into… to move them to another brand." (count from the same query). Database `RESTRICT` is the backstop.
- **Merge into…** in the edit dialog (Admins and Talent Managers): opens a confirm dialog with a searchable picker of the agency's other brands. Text: "Move N campaigns from **Space n k** to **Space NK** and delete Space n k? This can't be undone." On confirm, calls `merge_brands` (via `supabase.rpc`), then toasts "Merged: N campaigns moved to Space NK" and refreshes brands and campaigns. Hook: `useMergeBrands` in `useBrands.tsx`.
- **Creators** (role `creator`) see the list read-only: no Add, no edit dialog, no Delete.
- Empty state: "No brands yet. Add your first brand, or they'll be created when you add campaigns."

### Hook `src/hooks/useBrands.tsx`
- `useBrands()` → the agency's brands, with each brand's live campaigns (`campaigns` where `campaign_status='active'`, selecting `id, title, creator_id, creators(name)`), query key `['brands']`.
- `useCreateBrand`, `useUpdateBrand`, `useDeleteBrand`: invalidate `['brands']` and, for update (rename), the campaign queries too (since `campaign.brand` changes).
- `useCreateBrand` is also used by the brand picker's "Add" option.

### Brand picker `src/components/brands/BrandSelect.tsx`
- Searchable dropdown (shadcn `Popover` + `Command`, as in the mockup's "Search brands"), value = `brand_id`.
- Last item when the search text has no exact match: **+ Add "typed text"**, which creates the brand (name only) and selects it. Hidden for Creators (they can't edit campaigns anyway).
- Used in all three editing places below.

### Where a brand is set
1. **Create Campaign dialog** (`CreateCampaignDialog.tsx`): `renderField` handles `col.type === "brand"` with `BrandSelect`; the `title` column renders as a normal text input. Validation: Title and Brand required ("Title is required", "Brand is required"). Sends `title` and `brand_id` (not brand text).
2. **Tracker inline cell** (`CampaignTracker.tsx` `case "brand"`): `BrandSelect` in compact form instead of `EditableCell`; updates `brand_id`. New `case "title"`: `EditableCell`, required (reverts to the old value if cleared).
3. **Campaign detail modal** (`CampaignDetailModal.tsx`): Title field + `BrandSelect`; dialog heading shows the **title**, with the brand as a subtitle.
4. **Excel import** (`CampaignTracker.tsx` import handler): reads `Title`/`title`; if missing, the title defaults to the brand. Sends brand **text**; the database trigger finds or creates the brand. If a row has no brand, skip it and report "N rows skipped: no brand" in the result toast, rather than creating "Untitled Campaign". The **template download** gains a Title column.
5. **Quick "Add row"** (`addNewRow`): stops inserting a placeholder "Untitled Campaign". It opens the Create Campaign dialog with the current creator preselected instead. (My call: it's the only way to honour "title and brand required" without a placeholder brand.)

`useCampaigns` types/mapping gain `title` and `brand_id`; `useCreateCampaign` / `useUpdateCampaign` accept them.

### Where the title replaces the brand as the campaign's name
Readers that name the campaign switch from `brand` to `title`:
- Campaign detail modal heading (brand becomes subtitle).
- Calendar events (`useCampaigns` event titles, `UpcomingEventsCalendar`): `"<title> (Launch|Live)"`.
- In-app notifications created in `useCampaigns` ("Campaign "<title>" has been created…").
- Dashboard **Recent Campaigns**: show title as the campaign name, brand as secondary text.
- **Global search**: match title and brand; show title, brand underneath.
- Share-content email subject/body: "<title> Campaign Content: …".
- Tracker search matches title as well as brand and creator.

Places that mean the brand specifically (Brand column, Brands page, BrandSelect) keep using the brand.

### Column-schema editor
`ColumnType` gains `'brand'`. `title` and `brand` are system columns (`SYSTEM_COLUMN_KEYS`), always required; the Agency Settings column editor must not let an admin change their type or deactivate **title** (brand can still be deactivated as today, though the create form still requires it — keep current behaviour for brand's `active` flag and verify the create dialog still shows Brand when it's required; if brand is inactive in a schema, the create dialog shows it anyway because it's required). `DEFAULT_COLUMNS` gains `title` at order 0 and `brand` with type `brand`.

## Testing

- **Vitest:** `BrandSelect` (filters, add-new appears only without an exact match, hidden for creators); `useBrands` mutations invalidate the right keys (same pattern as `usePlatformAdmin.test.tsx`); Create Campaign requires title and brand.
- **Database dry run** (DO block + rollback, as for 052–055) on production data before applying: brand counts per agency, every campaign linked, no blank titles, trigger creates a brand from text, rename propagates, delete of a used brand fails, cross-agency `brand_id` rejected, Creator can't insert a brand, `merge_brands` moves campaigns and deletes the source (and is refused for a Creator, across agencies, and for source = target), old-client text edit on a linked campaign moves it to the typed brand.
- **Playwright e2e** against the local dev server with a temporary agency (same harness as PR #56): add a brand on the Brands page; create a campaign picking it; pick a brand via "+ Add" in the dropdown; change brand inline; rename the brand and see the tracker update; merge two brands and see the campaigns move and the duplicate disappear; live-campaign chip appears when status is Active; Creator sees the page read-only; Excel import with an unknown brand creates it; cleanup leaves nothing behind.
- CI (typecheck, lint, test, build) green.

## Rollout

1. Apply `056` to production after the dry run (as with 054/055), regenerate types.
2. Merge the PR (Vercel deploys).
3. Between migration and deploy, the old UI keeps working: it sends brand text and no title, and the trigger links/creates the brand and defaults the title.

## Left to the builder

- Exact component styling within the existing shadcn/Tailwind look (no new colours; #48 is changing theming in parallel, so use theme tokens only and don't touch `Sidebar.tsx` beyond adding the item).
- Sorting and pagination: none needed at current sizes (≤ ~25 brands per agency).
- Whether live-campaign chips deep-link to the campaign or just the creator's tracker, depending on what the tracker already supports.
