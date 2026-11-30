-- ============================================================
-- Migration 056: Agency colour themes (issue #48)
-- Ready-made themes live in brand_themes (managed by platform admins).
-- Each agency either points at a ready-made theme (theme_id) or keeps
-- its own 6 colours (custom_theme). Both NULL = the default theme.
-- Re-runnable.
-- ============================================================

-- 1. Validator shared by brand_themes.colors and agencies.custom_theme:
--    an object with all 6 keys, each a #RRGGBB hex colour.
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

-- 2. Ready-made themes
CREATE TABLE IF NOT EXISTS public.brand_themes (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT        NOT NULL UNIQUE,
  description TEXT,
  colors      JSONB       NOT NULL CHECK (public.is_valid_theme_colors(colors)),
  is_default  BOOLEAN     NOT NULL DEFAULT FALSE,
  is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
  sort_order  INT         NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- At most one default theme
CREATE UNIQUE INDEX IF NOT EXISTS brand_themes_one_default
  ON public.brand_themes ((is_default)) WHERE is_default;

DROP TRIGGER IF EXISTS update_brand_themes_updated_at ON public.brand_themes;
CREATE TRIGGER update_brand_themes_updated_at
  BEFORE UPDATE ON public.brand_themes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 3. RLS: everyone signed in can read themes (the picker needs them);
--    only platform admins can change them.
ALTER TABLE public.brand_themes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can read brand themes" ON public.brand_themes;
CREATE POLICY "Authenticated can read brand themes" ON public.brand_themes
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Platform admins manage brand themes" ON public.brand_themes;
CREATE POLICY "Platform admins manage brand themes" ON public.brand_themes
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- 4. The agency's choice
ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS theme_id UUID REFERENCES public.brand_themes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custom_theme JSONB;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agencies_custom_theme_valid') THEN
    ALTER TABLE public.agencies
      ADD CONSTRAINT agencies_custom_theme_valid
      CHECK (custom_theme IS NULL OR public.is_valid_theme_colors(custom_theme));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agencies_one_theme_source') THEN
    ALTER TABLE public.agencies
      ADD CONSTRAINT agencies_one_theme_source
      CHECK (theme_id IS NULL OR custom_theme IS NULL);
  END IF;
END $$;

-- Note: updating agencies.theme_id / custom_theme is already covered by the
-- "Admins can update agency" policy (migration 016) for agency admins, and by
-- "Platform admins can update all agencies" (migration 040).

-- 5. Starting themes
INSERT INTO public.brand_themes (name, description, colors, is_default, sort_order) VALUES
  ('LA Edit Violet', 'Original studio palette with vibrant violet accents.',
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
ON CONFLICT (name) DO NOTHING;
