import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isThemeColors, type BrandTheme, type ThemeColors } from "@/lib/theme";

const BRAND_THEMES_KEY = ["brand-themes"] as const;

/** Ready-made themes (active and retired), in display order. Rows with invalid colours are dropped. */
export function useBrandThemes() {
  return useQuery({
    queryKey: BRAND_THEMES_KEY,
    queryFn: async (): Promise<BrandTheme[]> => {
      const { data, error } = await supabase
        .from("brand_themes")
        .select("*")
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return (data ?? [])
        .filter((row) => isThemeColors(row.colors))
        .map((row) => ({
          id: row.id,
          name: row.name,
          description: row.description,
          colors: row.colors as unknown as ThemeColors,
          is_default: row.is_default,
          is_active: row.is_active,
          sort_order: row.sort_order,
        }));
    },
  });
}

/** Saves an agency's choice: a ready-made theme or its own colours (never both). */
export function useUpdateAgencyTheme() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      agencyId,
      themeId,
      customTheme,
    }: {
      agencyId: string;
      themeId: string | null;
      customTheme: ThemeColors | null;
    }) => {
      const { error } = await supabase
        .from("agencies")
        .update({ theme_id: themeId, custom_theme: customTheme })
        .eq("id", agencyId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["current-agency"] });
    },
  });
}

/** Platform admin: create (no id) or edit a ready-made theme. */
export function useSaveBrandTheme() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...theme
    }: {
      id?: string;
      name: string;
      description: string | null;
      colors: ThemeColors;
      sort_order: number;
    }) => {
      const { error } = id
        ? await supabase.from("brand_themes").update(theme).eq("id", id)
        : await supabase.from("brand_themes").insert(theme);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BRAND_THEMES_KEY });
    },
  });
}

/** Platform admin: make a theme the default (and active). */
export function useSetDefaultBrandTheme() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      // Clear the old default first: at most one default is allowed.
      const cleared = await supabase.from("brand_themes").update({ is_default: false }).eq("is_default", true);
      if (cleared.error) throw cleared.error;
      const set = await supabase.from("brand_themes").update({ is_default: true, is_active: true }).eq("id", id);
      if (set.error) throw set.error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BRAND_THEMES_KEY });
    },
  });
}

/** Platform admin: retire or restore a theme. The default theme can't be retired. */
export function useSetBrandThemeActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const themes = queryClient.getQueryData<BrandTheme[]>(BRAND_THEMES_KEY) ?? [];
      if (!is_active && themes.some((t) => t.id === id && t.is_default)) {
        throw new Error("The default theme can't be retired");
      }
      const { error } = await supabase.from("brand_themes").update({ is_active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BRAND_THEMES_KEY });
    },
  });
}

/** Platform admin: how many agencies use each ready-made theme. */
export function useBrandThemeUsage() {
  return useQuery({
    queryKey: ["platform-admin", "brand-theme-usage"],
    queryFn: async (): Promise<Record<string, number>> => {
      const { data, error } = await supabase.from("agencies").select("theme_id");
      if (error) throw error;
      const usage: Record<string, number> = {};
      for (const { theme_id } of data ?? []) {
        if (theme_id) usage[theme_id] = (usage[theme_id] ?? 0) + 1;
      }
      return usage;
    },
  });
}
