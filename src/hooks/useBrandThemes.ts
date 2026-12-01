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
