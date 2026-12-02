-- Checks for migration 056 (Brand Directory, #58).
--
-- Run AFTER the migration, inside one transaction that is rolled back:
--   BEGIN; <056_brand_directory.sql> <this file> ROLLBACK;
-- Each check raises 'CHECK FAILED: <name>' on failure. The last statement
-- returns 'ALL CHECKS PASSED'.
--
-- IDs are passed between blocks through transaction-local settings
-- (dryrun.*), which every role can read after a role switch.

-- 0. backfill_keeps_updated_at: runs first, before anything here writes a
--    campaign. now() is the transaction start, so a bump by the migration's
--    backfill shows up as a recent updated_at.
DO $$ BEGIN
  IF (SELECT count(*) FROM public.campaigns
      WHERE updated_at > now() - interval '1 minute') <> 0 THEN
    RAISE EXCEPTION 'CHECK FAILED: backfill_keeps_updated_at';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Setup (as postgres): agencies A and B via sign-up, plus a creator in A.
-- ---------------------------------------------------------------------------
select set_config('search_path', 'auth,public', true);

DO $$
DECLARE
  v_ts   text := to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS');
  v_a    uuid := gen_random_uuid();
  v_b    uuid := gen_random_uuid();
  v_c    uuid := gen_random_uuid();
  v_ag_a uuid;
  v_ag_b uuid;
BEGIN
  INSERT INTO auth.users (id, email, instance_id, aud, role, encrypted_password,
                          email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at)
  VALUES (v_a, 'dryrun-a-' || v_ts || '@example.invalid', '00000000-0000-0000-0000-000000000000',
          'authenticated', 'authenticated', '', now(), '{}',
          jsonb_build_object('agency_name', 'DRYRUN A ' || v_ts), now(), now()),
         (v_b, 'dryrun-b-' || v_ts || '@example.invalid', '00000000-0000-0000-0000-000000000000',
          'authenticated', 'authenticated', '', now(), '{}',
          jsonb_build_object('agency_name', 'DRYRUN B ' || v_ts), now(), now());

  SELECT agency_id INTO v_ag_a FROM public.profiles WHERE id = v_a;
  SELECT agency_id INTO v_ag_b FROM public.profiles WHERE id = v_b;

  INSERT INTO public.agency_invitations (agency_id, email, role)
  VALUES (v_ag_a, 'dryrun-c-' || v_ts || '@example.invalid', 'creator');

  INSERT INTO auth.users (id, email, instance_id, aud, role, encrypted_password,
                          email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at)
  VALUES (v_c, 'dryrun-c-' || v_ts || '@example.invalid', '00000000-0000-0000-0000-000000000000',
          'authenticated', 'authenticated', '', now(), '{}', '{}', now(), now());

  IF v_ag_a IS NULL OR v_ag_b IS NULL
     OR (SELECT role FROM public.agency_members WHERE user_id = v_a) <> 'admin'
     OR (SELECT role FROM public.agency_members WHERE user_id = v_b) <> 'admin'
     OR (SELECT agency_id FROM public.profiles WHERE id = v_c) IS DISTINCT FROM v_ag_a
     OR (SELECT role FROM public.agency_members WHERE user_id = v_c) <> 'creator' THEN
    RAISE EXCEPTION 'CHECK FAILED: setup';
  END IF;

  PERFORM set_config('dryrun.user_a', v_a::text, true);
  PERFORM set_config('dryrun.user_b', v_b::text, true);
  PERFORM set_config('dryrun.user_c', v_c::text, true);
  PERFORM set_config('dryrun.agency_a', v_ag_a::text, true);
  PERFORM set_config('dryrun.agency_b', v_ag_b::text, true);
END $$;

select set_config('search_path', 'public', true);

-- ---------------------------------------------------------------------------
-- Backfill and schema checks (as postgres, all agencies)
-- ---------------------------------------------------------------------------

-- 1. backfill_linked
DO $$ BEGIN
  IF (SELECT count(*) FROM public.campaigns
      WHERE brand_id IS NULL
        AND lower(btrim(brand)) <> 'untitled campaign'
        AND btrim(brand) <> '') <> 0 THEN
    RAISE EXCEPTION 'CHECK FAILED: backfill_linked';
  END IF;
END $$;

-- 2. backfill_titles
DO $$ BEGIN
  IF (SELECT count(*) FROM public.campaigns WHERE title IS NULL OR btrim(title) = '') <> 0 THEN
    RAISE EXCEPTION 'CHECK FAILED: backfill_titles';
  END IF;
END $$;

-- 3. backfill_case_merge
DO $$
DECLARE
  v_agency uuid;
  v_brand  uuid;
BEGIN
  SELECT id INTO v_agency FROM public.agencies WHERE name = 'Aquarius Creative Test';
  IF v_agency IS NULL THEN
    RAISE EXCEPTION 'CHECK FAILED: backfill_case_merge (agency not found)';
  END IF;
  IF (SELECT count(*) FROM public.brands
      WHERE agency_id = v_agency AND lower(btrim(name)) = 'jd sports') <> 1 THEN
    RAISE EXCEPTION 'CHECK FAILED: backfill_case_merge (brand count)';
  END IF;
  SELECT id INTO v_brand FROM public.brands
  WHERE agency_id = v_agency AND lower(btrim(name)) = 'jd sports';
  IF (SELECT count(*) FROM public.campaigns
      WHERE agency_id = v_agency AND title IN ('JD sports', 'JD Sports')) <> 2
     OR EXISTS (SELECT 1 FROM public.campaigns
                WHERE agency_id = v_agency AND title IN ('JD sports', 'JD Sports')
                  AND brand_id IS DISTINCT FROM v_brand) THEN
    RAISE EXCEPTION 'CHECK FAILED: backfill_case_merge (campaign links)';
  END IF;
END $$;

-- 17. schemas_have_title (every stored schema, and the default for new agencies)
DO $$
DECLARE
  v_cols jsonb;
BEGIN
  FOR v_cols IN
    SELECT columns FROM public.agency_column_schemas
    UNION ALL
    SELECT public.default_campaign_columns()
  LOOP
    IF (SELECT count(*) FROM jsonb_array_elements(v_cols) e WHERE e->>'key' = 'title') <> 1
       OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_cols) e
                      WHERE e->>'key' = 'title'
                        AND (e->>'order')::int = 0
                        AND (e->>'required')::boolean
                        AND (e->>'active')::boolean)
       OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_cols) e
                      WHERE e->>'key' = 'brand' AND e->>'type' = 'brand')
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_cols) e
                  WHERE e->>'key' = 'brand' AND e->>'type' <> 'brand') THEN
      RAISE EXCEPTION 'CHECK FAILED: schemas_have_title';
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- As agency B admin: create a brand of B's own (used by checks 9 and 16).
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('dryrun.user_b'), 'role', 'authenticated')::text, true);

DO $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.brands (agency_id, name)
  VALUES (current_setting('dryrun.agency_b')::uuid, 'Bravo Brand')
  RETURNING id INTO v_id;
  PERFORM set_config('dryrun.brand_b', v_id::text, true);
END $$;

reset role;

-- ---------------------------------------------------------------------------
-- As agency A admin
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('dryrun.user_a'), 'role', 'authenticated')::text, true);

-- 4. text_creates_brand
DO $$
DECLARE
  v_agency uuid := current_setting('dryrun.agency_a')::uuid;
  v_camp   uuid;
  v_brand  uuid;
  v_row    record;
BEGIN
  INSERT INTO public.campaigns (brand) VALUES ('  Kelp & Co. ') RETURNING id INTO v_camp;
  SELECT id INTO v_brand FROM public.brands WHERE agency_id = v_agency AND name = 'Kelp & Co.';
  SELECT * INTO v_row FROM public.campaigns WHERE id = v_camp;
  IF v_brand IS NULL
     OR v_row.agency_id IS DISTINCT FROM v_agency
     OR v_row.brand_id IS DISTINCT FROM v_brand
     OR v_row.brand IS DISTINCT FROM 'Kelp & Co.'
     OR v_row.title IS DISTINCT FROM 'Kelp & Co.' THEN
    RAISE EXCEPTION 'CHECK FAILED: text_creates_brand';
  END IF;
  PERFORM set_config('dryrun.camp_4', v_camp::text, true);
  PERFORM set_config('dryrun.brand_kelp', v_brand::text, true);
END $$;

-- 5. text_matches_case_insensitive
DO $$
DECLARE
  v_agency uuid := current_setting('dryrun.agency_a')::uuid;
  v_before int;
  v_camp   uuid;
BEGIN
  SELECT count(*) INTO v_before FROM public.brands WHERE agency_id = v_agency;
  INSERT INTO public.campaigns (brand) VALUES ('KELP & CO.') RETURNING id INTO v_camp;
  IF (SELECT brand_id FROM public.campaigns WHERE id = v_camp)
       IS DISTINCT FROM current_setting('dryrun.brand_kelp')::uuid
     OR (SELECT count(*) FROM public.brands WHERE agency_id = v_agency) <> v_before THEN
    RAISE EXCEPTION 'CHECK FAILED: text_matches_case_insensitive';
  END IF;
  PERFORM set_config('dryrun.camp_5', v_camp::text, true);
END $$;

-- 6. placeholder_not_brand
DO $$
DECLARE
  v_camp uuid;
BEGIN
  INSERT INTO public.campaigns (brand) VALUES ('untitled campaign') RETURNING id INTO v_camp;
  IF EXISTS (SELECT 1 FROM public.brands WHERE lower(btrim(name)) = 'untitled campaign')
     OR (SELECT brand_id FROM public.campaigns WHERE id = v_camp) IS NOT NULL THEN
    RAISE EXCEPTION 'CHECK FAILED: placeholder_not_brand';
  END IF;
END $$;

-- 7. old_client_text_edit_moves
DO $$
DECLARE
  v_agency uuid := current_setting('dryrun.agency_a')::uuid;
  v_camp   uuid := current_setting('dryrun.camp_4')::uuid;
  v_kelp   uuid := current_setting('dryrun.brand_kelp')::uuid;
  v_velvet uuid;
BEGIN
  UPDATE public.campaigns SET brand = 'Velvet Root' WHERE id = v_camp;
  SELECT id INTO v_velvet FROM public.brands WHERE agency_id = v_agency AND name = 'Velvet Root';
  IF v_velvet IS NULL
     OR v_velvet = v_kelp
     OR (SELECT brand_id FROM public.campaigns WHERE id = v_camp) IS DISTINCT FROM v_velvet
     OR (SELECT name FROM public.brands WHERE id = v_kelp) IS DISTINCT FROM 'Kelp & Co.' THEN
    RAISE EXCEPTION 'CHECK FAILED: old_client_text_edit_moves';
  END IF;
  PERFORM set_config('dryrun.brand_velvet', v_velvet::text, true);
END $$;

-- 8. rename_propagates
DO $$
DECLARE
  v_kelp uuid := current_setting('dryrun.brand_kelp')::uuid;
BEGIN
  UPDATE public.brands SET name = 'Kelp and Co' WHERE id = v_kelp;
  IF (SELECT count(*) FROM public.campaigns WHERE brand_id = v_kelp) = 0
     OR EXISTS (SELECT 1 FROM public.campaigns
                WHERE brand_id = v_kelp AND brand IS DISTINCT FROM 'Kelp and Co') THEN
    RAISE EXCEPTION 'CHECK FAILED: rename_propagates';
  END IF;
END $$;

-- 8b. rename_to_placeholder_blocked
DO $$
DECLARE
  v_state text;
BEGIN
  BEGIN
    UPDATE public.brands SET name = 'Untitled Campaign'
    WHERE id = current_setting('dryrun.brand_kelp')::uuid;
  EXCEPTION WHEN others THEN
    v_state := SQLSTATE;
  END;
  IF v_state IS DISTINCT FROM '23514' THEN
    RAISE EXCEPTION 'CHECK FAILED: rename_to_placeholder_blocked (%)', coalesce(v_state, 'no error');
  END IF;
END $$;

-- 9. cross_agency_rejected
DO $$
DECLARE
  v_err text;
BEGIN
  BEGIN
    INSERT INTO public.campaigns (brand, brand_id)
    VALUES ('Bravo Brand', current_setting('dryrun.brand_b')::uuid);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  IF v_err IS NULL OR v_err NOT LIKE '%Brand belongs to another agency%' THEN
    RAISE EXCEPTION 'CHECK FAILED: cross_agency_rejected (%)', coalesce(v_err, 'no error');
  END IF;
END $$;

-- 10. delete_used_blocked
DO $$
DECLARE
  v_state text;
BEGIN
  BEGIN
    DELETE FROM public.brands WHERE id = current_setting('dryrun.brand_kelp')::uuid;
  EXCEPTION WHEN others THEN
    v_state := SQLSTATE;
  END;
  IF v_state IS DISTINCT FROM '23503' THEN
    RAISE EXCEPTION 'CHECK FAILED: delete_used_blocked (%)', coalesce(v_state, 'no error');
  END IF;
END $$;

reset role;

-- ---------------------------------------------------------------------------
-- As the creator in agency A
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('dryrun.user_c'), 'role', 'authenticated')::text, true);

-- 11. creator_cannot_write
DO $$
DECLARE
  v_agency uuid := current_setting('dryrun.agency_a')::uuid;
  v_state  text;
  v_rows   int;
BEGIN
  BEGIN
    INSERT INTO public.brands (agency_id, name) VALUES (v_agency, 'Creator Brand');
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN others THEN
    v_state := SQLSTATE;
  END;
  -- Pass: rejected by RLS (42501), or no error and 0 rows written.
  IF NOT (v_state = '42501' OR (v_state IS NULL AND v_rows = 0)) THEN
    RAISE EXCEPTION 'CHECK FAILED: creator_cannot_write (insert: %, rows %)', v_state, v_rows;
  END IF;
  IF (SELECT count(*) FROM public.brands WHERE agency_id = v_agency) = 0
     OR (SELECT count(*) FROM public.brands WHERE agency_id <> v_agency) <> 0 THEN
    RAISE EXCEPTION 'CHECK FAILED: creator_cannot_write (select)';
  END IF;
END $$;

-- 16 (part). merge_refusals: a creator cannot merge
DO $$
DECLARE
  v_err text;
BEGIN
  BEGIN
    PERFORM public.merge_brands(current_setting('dryrun.brand_velvet')::uuid,
                                current_setting('dryrun.brand_kelp')::uuid);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  IF v_err IS NULL THEN
    RAISE EXCEPTION 'CHECK FAILED: merge_refusals (creator)';
  END IF;
END $$;

reset role;

-- ---------------------------------------------------------------------------
-- As agency B admin
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('dryrun.user_b'), 'role', 'authenticated')::text, true);

-- 12. isolation
DO $$ BEGIN
  IF (SELECT count(*) FROM public.brands
      WHERE agency_id = current_setting('dryrun.agency_a')::uuid) <> 0 THEN
    RAISE EXCEPTION 'CHECK FAILED: isolation';
  END IF;
END $$;

reset role;

-- ---------------------------------------------------------------------------
-- As agency A admin: merging
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', current_setting('dryrun.user_a'), 'role', 'authenticated')::text, true);

-- 13 + 14. merge_moves_and_deletes, merge_copies_empty_contacts
DO $$
DECLARE
  v_velvet uuid := current_setting('dryrun.brand_velvet')::uuid;
  v_kelp   uuid := current_setting('dryrun.brand_kelp')::uuid;
  v_moved  int;
BEGIN
  UPDATE public.brands SET phone = '083 000', email = 'velvet@example.invalid' WHERE id = v_velvet;
  UPDATE public.brands SET phone = NULL, email = 'kelp@example.invalid' WHERE id = v_kelp;

  v_moved := public.merge_brands(v_velvet, v_kelp);

  IF v_moved IS DISTINCT FROM 1
     OR EXISTS (SELECT 1 FROM public.brands WHERE id = v_velvet)
     OR (SELECT brand FROM public.campaigns WHERE id = current_setting('dryrun.camp_4')::uuid)
          IS DISTINCT FROM 'Kelp and Co'
     OR (SELECT brand_id FROM public.campaigns WHERE id = current_setting('dryrun.camp_4')::uuid)
          IS DISTINCT FROM v_kelp THEN
    RAISE EXCEPTION 'CHECK FAILED: merge_moves_and_deletes';
  END IF;

  IF (SELECT phone FROM public.brands WHERE id = v_kelp) IS DISTINCT FROM '083 000'
     OR (SELECT email FROM public.brands WHERE id = v_kelp) IS DISTINCT FROM 'kelp@example.invalid' THEN
    RAISE EXCEPTION 'CHECK FAILED: merge_copies_empty_contacts';
  END IF;
END $$;

-- 15. merge_empty_source
DO $$
DECLARE
  v_empty uuid;
  v_moved int;
BEGIN
  INSERT INTO public.brands (agency_id, name)
  VALUES (current_setting('dryrun.agency_a')::uuid, 'Empty Brand')
  RETURNING id INTO v_empty;
  v_moved := public.merge_brands(v_empty, current_setting('dryrun.brand_kelp')::uuid);
  IF v_moved IS DISTINCT FROM 0 OR EXISTS (SELECT 1 FROM public.brands WHERE id = v_empty) THEN
    RAISE EXCEPTION 'CHECK FAILED: merge_empty_source';
  END IF;
END $$;

-- 16. merge_refusals: same brand, and a source from another agency
DO $$
DECLARE
  v_kelp uuid := current_setting('dryrun.brand_kelp')::uuid;
  v_err  text;
BEGIN
  BEGIN
    PERFORM public.merge_brands(v_kelp, v_kelp);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  IF v_err IS NULL THEN
    RAISE EXCEPTION 'CHECK FAILED: merge_refusals (same brand)';
  END IF;

  v_err := NULL;
  BEGIN
    PERFORM public.merge_brands(current_setting('dryrun.brand_b')::uuid, v_kelp);
  EXCEPTION WHEN others THEN
    v_err := SQLERRM;
  END;
  IF v_err IS NULL THEN
    RAISE EXCEPTION 'CHECK FAILED: merge_refusals (other agency)';
  END IF;
END $$;

reset role;

-- 18. agency_delete_cascades: as the owner role, deleting agency A must
--     succeed while A still has campaigns linked to A's brands (agencies
--     cascade to both brands and campaigns), and leave nothing behind.
DO $$
DECLARE
  v_agency uuid := current_setting('dryrun.agency_a')::uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.campaigns c
                 JOIN public.brands b ON b.id = c.brand_id
                 WHERE c.agency_id = v_agency AND b.agency_id = v_agency) THEN
    RAISE EXCEPTION 'CHECK FAILED: agency_delete_cascades (setup: no linked campaigns in A)';
  END IF;

  DELETE FROM public.agencies WHERE id = v_agency;

  IF EXISTS (SELECT 1 FROM public.brands WHERE agency_id = v_agency)
     OR EXISTS (SELECT 1 FROM public.campaigns WHERE agency_id = v_agency) THEN
    RAISE EXCEPTION 'CHECK FAILED: agency_delete_cascades (rows left behind)';
  END IF;
END $$;

select 'ALL CHECKS PASSED' as result;
