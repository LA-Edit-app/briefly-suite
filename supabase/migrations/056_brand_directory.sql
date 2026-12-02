-- Issue #58: Brand Directory and campaign titles.
--
--   brands           one row per brand per agency, with contact details
--   campaigns.brand_id  links a campaign to its brand
--   campaigns.title     the campaign's own name (was the brand text)
--
-- Rules enforced here:
--   * one brand per name per agency, ignoring case and surrounding spaces
--   * campaigns.brand always shows the linked brand's current name
--   * writers that only send brand text (older clients, Excel import) are
--     linked to the agency's brand of that name, created if missing
--   * a brand that campaigns use cannot be deleted; merge it instead
--   * Creators can view the directory but not change it

-- 1. The brands table.
CREATE TABLE public.brands (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id     uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (btrim(name) <> '')
                CONSTRAINT brands_name_not_placeholder CHECK (lower(btrim(name)) <> 'untitled campaign'),
  contact_name  text,
  contact_title text,
  email         text,
  phone         text,
  created_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX brands_agency_name_unique ON public.brands (agency_id, lower(btrim(name)));
CREATE INDEX idx_brands_agency_id ON public.brands (agency_id);

CREATE TRIGGER brands_set_updated_at
  BEFORE UPDATE ON public.brands
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Brands select" ON public.brands
  FOR SELECT USING (agency_id = public.current_agency_id());
CREATE POLICY "Platform admins can read all brands" ON public.brands
  FOR SELECT USING (public.is_platform_admin());
CREATE POLICY "Brands insert" ON public.brands
  FOR INSERT WITH CHECK (agency_id = public.current_agency_id() AND public.current_user_agency_role() <> 'creator');
CREATE POLICY "Brands update" ON public.brands
  FOR UPDATE USING (agency_id = public.current_agency_id() AND public.current_user_agency_role() <> 'creator')
  WITH CHECK (agency_id = public.current_agency_id());
CREATE POLICY "Brands delete" ON public.brands
  FOR DELETE USING (agency_id = public.current_agency_id() AND public.current_user_agency_role() <> 'creator');

-- 2. New campaign columns. title starts nullable and is constrained after the backfill.
ALTER TABLE public.campaigns
  ADD COLUMN brand_id uuid REFERENCES public.brands(id) ON DELETE RESTRICT,
  ADD COLUMN title text;
CREATE INDEX idx_campaigns_brand_id ON public.campaigns (brand_id);

-- The backfill must not change campaigns.updated_at.
ALTER TABLE public.campaigns DISABLE TRIGGER update_campaigns_updated_at;

-- 3. Title = the original brand text, before the brand spelling is normalised,
--    so a campaign typed as "JD sports" keeps that wording.
UPDATE public.campaigns
SET title = CASE WHEN btrim(brand) = '' THEN 'Untitled Campaign' ELSE btrim(brand) END;

-- 4. One brand per distinct name per agency. Name = the most common spelling,
--    ties going to the most recent campaign. Blank and the "Untitled Campaign"
--    placeholder never become brands.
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

-- 5. Link campaigns and line their brand text up with the chosen spelling.
--    Campaigns with no usable brand keep brand_id NULL.
UPDATE public.campaigns c
SET brand_id = b.id,
    brand    = b.name
FROM public.brands b
WHERE b.agency_id = c.agency_id
  AND lower(btrim(b.name)) = lower(btrim(c.brand));

ALTER TABLE public.campaigns ENABLE TRIGGER update_campaigns_updated_at;

-- 6. Constrain title.
ALTER TABLE public.campaigns
  ALTER COLUMN title SET NOT NULL,
  ADD CONSTRAINT campaigns_title_not_blank CHECK (btrim(title) <> '');

-- 7. Keep campaigns.brand and campaigns.brand_id in step.
--    Fires after campaigns_set_agency (BEFORE triggers run in name order),
--    so agency_id is already filled on insert.
CREATE OR REPLACE FUNCTION public.sync_campaign_brand()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_text   text := btrim(coalesce(NEW.brand, ''));
  v_name   text;
  v_agency uuid;
  v_id     uuid;
BEGIN
  -- An older client edited the brand text without touching the link:
  -- move the campaign to the brand of that name. Never rename the old brand.
  IF TG_OP = 'UPDATE'
     AND NEW.brand IS DISTINCT FROM OLD.brand
     AND NEW.brand_id IS NOT DISTINCT FROM OLD.brand_id THEN
    NEW.brand_id := NULL;
  END IF;

  IF NEW.brand_id IS NOT NULL THEN
    SELECT name, agency_id INTO v_name, v_agency FROM public.brands WHERE id = NEW.brand_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Brand not found' USING ERRCODE = 'P0001';
    END IF;
    IF v_agency IS DISTINCT FROM NEW.agency_id THEN
      RAISE EXCEPTION 'Brand belongs to another agency' USING ERRCODE = 'P0001';
    END IF;
    NEW.brand := v_name;

  ELSIF v_text <> '' AND lower(v_text) <> 'untitled campaign' AND NEW.agency_id IS NOT NULL THEN
    -- Find the agency's brand by name, creating it if missing.
    INSERT INTO public.brands (agency_id, name, created_by)
    VALUES (NEW.agency_id, v_text, auth.uid())
    ON CONFLICT (agency_id, lower(btrim(name))) DO NOTHING;

    SELECT id, name INTO v_id, v_name
    FROM public.brands
    WHERE agency_id = NEW.agency_id AND lower(btrim(name)) = lower(v_text);

    NEW.brand_id := v_id;
    NEW.brand    := v_name;

  ELSIF TG_OP = 'INSERT' AND v_text = '' THEN
    RAISE EXCEPTION 'A campaign needs a brand' USING ERRCODE = 'P0001';
  END IF;
  -- Otherwise (blank or "Untitled Campaign" text on edit, or the placeholder
  -- on insert) the campaign stays unlinked so someone can pick a brand.

  -- Older clients don't send a title: default it to the brand.
  IF TG_OP = 'INSERT' AND (NEW.title IS NULL OR btrim(NEW.title) = '') THEN
    NEW.title := NEW.brand;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER campaigns_sync_brand
  BEFORE INSERT OR UPDATE OF brand_id, brand, title ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.sync_campaign_brand();

-- Renaming a brand renames it on every campaign that uses it.
CREATE OR REPLACE FUNCTION public.propagate_brand_rename()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.name IS DISTINCT FROM OLD.name THEN
    UPDATE public.campaigns SET brand = NEW.name WHERE brand_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER brands_propagate_rename
  AFTER UPDATE OF name ON public.brands
  FOR EACH ROW EXECUTE FUNCTION public.propagate_brand_rename();

-- 8. Column setup: Title first as a system column, Brand becomes a brand picker.
--    No schema has a "title" key today; stop rather than create a duplicate.
DO $$
BEGIN
  IF EXISTS (SELECT 1
             FROM public.agency_column_schemas s, jsonb_array_elements(s.columns) e
             WHERE e->>'key' = 'title') THEN
    RAISE EXCEPTION 'A column schema already has a "title" column; resolve it before migration 056';
  END IF;
END $$;

UPDATE public.agency_column_schemas s
SET columns =
  jsonb_build_array('{"key":"title","label":"Title","type":"text","order":0,"active":true,"required":true,"width":"normal"}'::jsonb)
  || coalesce(
       (SELECT jsonb_agg(CASE WHEN x.e->>'key' = 'brand'
                              THEN jsonb_set(x.e, '{type}', '"brand"')
                              ELSE x.e END
                         ORDER BY x.ord)
        FROM jsonb_array_elements(s.columns) WITH ORDINALITY AS x(e, ord)),
       '[]'::jsonb);

CREATE OR REPLACE FUNCTION public.default_campaign_columns()
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
AS $function$
SELECT '[
  {"key":"title",        "label":"Title",           "type":"text",     "order":0,  "active":true, "required":true,  "width":"normal"},
  {"key":"brand",        "label":"Brand",           "type":"brand",    "order":1,  "active":true, "required":true,  "width":"normal"},
  {"key":"launchDate",   "label":"Launch Date",     "type":"date",     "order":2,  "active":true, "required":false, "width":"compact"},
  {"key":"activity",     "label":"Activity",        "type":"text",     "order":3,  "active":true, "required":false, "width":"wide"},
  {"key":"liveDate",     "label":"Live Date",       "type":"date",     "order":4,  "active":true, "required":false, "width":"compact"},
  {"key":"agPrice",      "label":"AG Price",        "type":"currency", "order":5,  "active":true, "required":false, "width":"compact"},
  {"key":"creatorFee",   "label":"Creator Fee",     "type":"currency", "order":6,  "active":true, "required":false, "width":"compact"},
  {"key":"shot",         "label":"Shot",            "type":"text",     "order":7,  "active":true, "required":false, "width":"normal"},
  {"key":"complete",     "label":"Status",          "type":"select",   "order":8,  "active":true, "required":false, "width":"compact",
   "options":[{"value":"Pending","label":"Pending"},{"value":"Active","label":"Active"},{"value":"Completed","label":"Completed"}]},
  {"key":"detailStatus", "label":"Detail Status",   "type":"select",   "order":9,  "active":true, "required":false, "width":"normal",
   "options":[{"value":"","label":"None"},{"value":"Awaiting details","label":"Awaiting details"}]},
  {"key":"invoiceNo",    "label":"Invoice No",      "type":"text",     "order":10, "active":true, "required":false, "width":"normal"},
  {"key":"paid",         "label":"Paid",            "type":"select",   "order":11, "active":true, "required":false, "width":"compact",
   "options":[{"value":"CHASED","label":"CHASED"},{"value":"17 Oct","label":"17 Oct"},{"value":"OCT","label":"OCT"},{"value":"NOV","label":"NOV"},{"value":"DEC","label":"DEC"}]},
  {"key":"includesVat",  "label":"Includes VAT",    "type":"select",   "order":12, "active":true, "required":false, "width":"compact",
   "options":[{"value":"VAT","label":"VAT"},{"value":"NO VAT","label":"NO VAT"}]},
  {"key":"currency",     "label":"Currency",        "type":"select",   "order":13, "active":true, "required":false, "width":"compact",
   "options":[{"value":"GBP","label":"GBP"},{"value":"EUR","label":"EUR"}]},
  {"key":"brandPOs",     "label":"Brand POs",       "type":"text",     "order":14, "active":true, "required":false, "width":"normal"},
  {"key":"paymentTerms", "label":"Payment Terms",   "type":"text",     "order":15, "active":true, "required":false, "width":"normal"}
]'::jsonb;
$function$;

-- 9. Merge two brands: move the source's campaigns to the target, fill the
--    target's empty contact fields from the source, delete the source.
--    Returns the number of campaigns moved.
CREATE OR REPLACE FUNCTION public.merge_brands(p_source uuid, p_target uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_agency uuid := public.current_agency_id();
  v_source public.brands%ROWTYPE;
  v_target public.brands%ROWTYPE;
  v_moved  integer;
BEGIN
  IF p_source IS NULL OR p_target IS NULL OR p_source = p_target THEN
    RAISE EXCEPTION 'Choose two different brands to merge' USING ERRCODE = 'P0001';
  END IF;
  IF v_agency IS NULL OR coalesce(public.current_user_agency_role(), 'creator') = 'creator' THEN
    RAISE EXCEPTION 'Only Admins and Talent Managers can merge brands' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_source FROM public.brands WHERE id = p_source FOR UPDATE;
  SELECT * INTO v_target FROM public.brands WHERE id = p_target FOR UPDATE;
  IF v_source.id IS NULL OR v_target.id IS NULL
     OR v_source.agency_id <> v_agency OR v_target.agency_id <> v_agency THEN
    RAISE EXCEPTION 'Both brands must belong to your agency' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.brands
  SET contact_name  = CASE WHEN nullif(btrim(contact_name), '')  IS NULL THEN v_source.contact_name  ELSE contact_name  END,
      contact_title = CASE WHEN nullif(btrim(contact_title), '') IS NULL THEN v_source.contact_title ELSE contact_title END,
      email         = CASE WHEN nullif(btrim(email), '')         IS NULL THEN v_source.email         ELSE email         END,
      phone         = CASE WHEN nullif(btrim(phone), '')         IS NULL THEN v_source.phone         ELSE phone         END
  WHERE id = p_target;

  -- The sync trigger rewrites campaigns.brand to the target's name.
  UPDATE public.campaigns SET brand_id = p_target WHERE brand_id = p_source;
  GET DIAGNOSTICS v_moved = ROW_COUNT;

  DELETE FROM public.brands WHERE id = p_source;

  RETURN v_moved;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.merge_brands(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_brands(uuid, uuid) TO authenticated;
