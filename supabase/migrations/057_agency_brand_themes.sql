-- ============================================================
-- Migration 057: Agency colour themes (issue #48)
-- brand_themes holds Briefly's built-in themes (agency_id NULL, read-only
-- in the app) and themes each agency saves for itself (agency_id set).
-- An agency points at one theme (theme_id); NULL = the default theme.
-- Re-runnable.
-- ============================================================

-- 1. Validator for theme colours: an object with all 6 keys,
--    each a #RRGGBB hex colour.
CREATE OR REPLACE FUNCTION public.is_valid_theme_colors(c JSONB)
RETURNS BOOLEAN
LANGUAGE SQL
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_typeof(c) = 'object'
     AND (SELECT bool_and(COALESCE(c ->> k ~ '^#[0-9A-Fa-f]{6}$', FALSE))
          FROM unnest(ARRAY['text', 'primary', 'selected_nav', 'background', 'card', 'border']) AS k);
$$;

-- 2. Themes
CREATE TABLE IF NOT EXISTS public.brand_themes (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id   UUID        REFERENCES public.agencies(id) ON DELETE CASCADE,
  name        TEXT        NOT NULL CHECK (btrim(name) <> ''),
  description TEXT,
  colors      JSONB       NOT NULL CHECK (public.is_valid_theme_colors(colors)),
  is_default  BOOLEAN     NOT NULL DEFAULT FALSE,
  is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
  sort_order  INT         NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW(),
  -- Only a built-in theme can be the default.
  CONSTRAINT brand_themes_default_is_builtin CHECK (agency_id IS NULL OR NOT is_default)
);

-- Names are unique among built-in themes, and within each agency.
CREATE UNIQUE INDEX IF NOT EXISTS brand_themes_builtin_name
  ON public.brand_themes (name) WHERE agency_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS brand_themes_agency_name
  ON public.brand_themes (agency_id, name) WHERE agency_id IS NOT NULL;

-- At most one default theme
CREATE UNIQUE INDEX IF NOT EXISTS brand_themes_one_default
  ON public.brand_themes ((is_default)) WHERE is_default;

DROP TRIGGER IF EXISTS update_brand_themes_updated_at ON public.brand_themes;
CREATE TRIGGER update_brand_themes_updated_at
  BEFORE UPDATE ON public.brand_themes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 3. RLS
--    Everyone signed in sees the built-in themes plus their own agency's.
--    Agency admins create, edit and delete their own agency's themes.
--    Built-in themes are changed only through migrations.
ALTER TABLE public.brand_themes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read brand themes" ON public.brand_themes;
DROP POLICY IF EXISTS "Platform admins manage brand themes" ON public.brand_themes;

DROP POLICY IF EXISTS "Read built-in and own agency themes" ON public.brand_themes;
CREATE POLICY "Read built-in and own agency themes" ON public.brand_themes
  FOR SELECT TO authenticated
  USING (agency_id IS NULL OR agency_id = public.current_agency_id());

DROP POLICY IF EXISTS "Agency admins add own themes" ON public.brand_themes;
CREATE POLICY "Agency admins add own themes" ON public.brand_themes
  FOR INSERT TO authenticated
  WITH CHECK (agency_id = public.current_agency_id() AND public.is_agency_admin());

DROP POLICY IF EXISTS "Agency admins edit own themes" ON public.brand_themes;
CREATE POLICY "Agency admins edit own themes" ON public.brand_themes
  FOR UPDATE TO authenticated
  USING (agency_id = public.current_agency_id() AND public.is_agency_admin())
  WITH CHECK (agency_id = public.current_agency_id() AND public.is_agency_admin());

DROP POLICY IF EXISTS "Agency admins delete own themes" ON public.brand_themes;
CREATE POLICY "Agency admins delete own themes" ON public.brand_themes
  FOR DELETE TO authenticated
  USING (agency_id = public.current_agency_id() AND public.is_agency_admin());

-- 4. The agency's choice. Deleting the theme sets it back to NULL (default).
ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS theme_id UUID REFERENCES public.brand_themes(id) ON DELETE SET NULL;

-- Note: updating agencies.theme_id is already covered by the
-- "Admins can update agency" policy (migration 016) for agency admins, and by
-- "Platform admins can update all agencies" (migration 040).

-- 5. Built-in themes
INSERT INTO public.brand_themes (name, description, colors, is_default, sort_order) VALUES
  ('Default Violet', 'Original studio palette with vibrant violet accents.',
   '{"text":"#241F2E","primary":"#7C3BED","selected_nav":"#F6F3FC","background":"#FFFFFF","card":"#FFFFFF","border":"#E4E2E9"}',
   TRUE, 0),
  ('Enhance Management', 'Deep navy and metallic gold.',
   '{"text":"#101D33","primary":"#C99520","selected_nav":"#F5E7C7","background":"#FAFAF8","card":"#FFFFFF","border":"#E5E5E5"}',
   FALSE, 10),
  ('Olive Blond', 'Warm olive-blond tones for editorial and beauty-forward work.',
   '{"text":"#241F2E","primary":"#BDAB7A","selected_nav":"#F3F0E8","background":"#FFFFFF","card":"#FFFFFF","border":"#E4E2E9"}',
   FALSE, 20),
  ('Midnight Gold', 'Premium dark-luxe mood with gold accents.',
   '{"text":"#241F2E","primary":"#F2B62C","selected_nav":"#F0F1F5","background":"#FFFFFF","card":"#FFFFFF","border":"#E4E2E9"}',
   FALSE, 30),
  ('Coral Pulse', 'Energetic social-first palette with coral highlights.',
   '{"text":"#241F2E","primary":"#F26550","selected_nav":"#FDEFED","background":"#FFFFFF","card":"#FFFFFF","border":"#E4E2E9"}',
   FALSE, 40)
ON CONFLICT (name) WHERE agency_id IS NULL DO NOTHING;
