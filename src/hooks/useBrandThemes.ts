import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isThemeColors, type BrandTheme, type ThemeColors } from "@/lib/theme";

const BRAND_THEMES_KEY = ["brand-themes"] as const;
const CURRENT_AGENCY_KEY = ["current-agency"] as const;

/**
 * Themes this user can see: Briefly's built-in ones plus their agency's own
 * (the database only returns those). Rows with invalid colours are dropped.
 */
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
          agency_id: row.agency_id,
        }));
    },
  });
}

/** Points the agency at a theme (built-in or its own). */
export function useUpdateAgencyTheme() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ agencyId, themeId }: { agencyId: string; themeId: string }) => {
      const { error } = await supabase.from("agencies").update({ theme_id: themeId }).eq("id", agencyId);
      if (error) throw error;
    },
    // Returned so callers' onSuccess runs after the agency has reloaded (no flash of the old theme).
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CURRENT_AGENCY_KEY }),
  });
}

/** Creates (no `id`) or edits one of the agency's own themes. Resolves to the theme's id. */
export function useSaveAgencyTheme() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      agencyId,
      name,
      colors,
    }: {
      id?: string;
      agencyId: string;
      name: string;
      colors: ThemeColors;
    }): Promise<string> => {
      const { data, error } = id
        ? await supabase.from("brand_themes").update({ name, colors }).eq("id", id).select("id").single()
        : await supabase
            .from("brand_themes")
            .insert({ agency_id: agencyId, name, colors })
            .select("id")
            .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BRAND_THEMES_KEY }),
  });
}

/** Deletes one of the agency's own themes. An agency using it falls back to the default. */
export function useDeleteAgencyTheme() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      const { error } = await supabase.from("brand_themes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: BRAND_THEMES_KEY }),
        queryClient.invalidateQueries({ queryKey: CURRENT_AGENCY_KEY }),
      ]),
  });
}
