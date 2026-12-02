import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentAgency } from "@/hooks/useAgencyMembers";
import { useBrandThemes } from "@/hooks/useBrandThemes";
import {
  FALLBACK_THEME_COLORS,
  isThemeColors,
  resolveThemeColors,
  themeToCssVars,
  type ThemeColors,
} from "@/lib/theme";

/** Last resolved agency colours, so the app doesn't flash the default while the agency loads. */
export const THEME_CACHE_KEY = "briefly.agency-theme-cache";
/** Old per-browser theme choice (before #48). */
const LEGACY_THEME_KEY = "laedit.brand-theme";

type BrandThemeContextValue = {
  /** The colours on screen right now (a preview, or the saved theme). */
  appliedColors: ThemeColors;
  /** The agency's saved theme. */
  savedColors: ThemeColors;
  /** Show colours without saving them; `null` goes back to the saved theme. */
  previewTheme: (colors: ThemeColors | null) => void;
};

const BrandThemeContext = createContext<BrandThemeContextValue | null>(null);

function readCache(): ThemeColors | null {
  try {
    const raw = window.localStorage.getItem(THEME_CACHE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return isThemeColors(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(colors: ThemeColors | null) {
  try {
    if (colors) window.localStorage.setItem(THEME_CACHE_KEY, JSON.stringify(colors));
    else window.localStorage.removeItem(THEME_CACHE_KEY);
  } catch {
    // Storage unavailable (private mode, blocked): the theme still applies, just without the cache.
  }
}

function applyColors(colors: ThemeColors) {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(themeToCssVars(colors))) {
    root.style.setProperty(name, value);
  }
}

export const BrandThemeProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const agencyQuery = useCurrentAgency();
  const themesQuery = useBrandThemes();

  const [cached, setCached] = useState<ThemeColors | null>(readCache);
  const [preview, setPreview] = useState<ThemeColors | null>(null);

  const loaded = !agencyQuery.isPending && !themesQuery.isPending;
  const resolved = useMemo(
    () =>
      loaded
        ? resolveThemeColors(agencyQuery.isError ? null : (agencyQuery.data ?? null), themesQuery.data ?? [])
        : null,
    [loaded, agencyQuery.isError, agencyQuery.data, themesQuery.data],
  );

  const savedColors = resolved ?? cached ?? FALLBACK_THEME_COLORS;
  const appliedColors = preview ?? savedColors;

  // Apply before paint so there is no flash of the wrong colours.
  useLayoutEffect(() => {
    applyColors(appliedColors);
  }, [appliedColors]);

  useEffect(() => {
    if (resolved) writeCache(resolved);
  }, [resolved]);

  useEffect(() => {
    try {
      window.localStorage.removeItem(LEGACY_THEME_KEY);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        // Anything fetched while signed out (e.g. an empty theme list) is stale now.
        queryClient.invalidateQueries({ queryKey: ["brand-themes"] });
        queryClient.invalidateQueries({ queryKey: ["current-agency"] });
        return;
      }
      if (event !== "SIGNED_OUT") return;
      // The next person on this browser must not see the previous agency's colours.
      setPreview(null);
      setCached(null);
      writeCache(null);
      queryClient.removeQueries({ queryKey: ["current-agency"] });
      applyColors(FALLBACK_THEME_COLORS);
    });
    return () => subscription.unsubscribe();
  }, [queryClient]);

  const previewTheme = useCallback((colors: ThemeColors | null) => setPreview(colors), []);

  const value = useMemo<BrandThemeContextValue>(
    () => ({ appliedColors, savedColors, previewTheme }),
    [appliedColors, savedColors, previewTheme],
  );

  return <BrandThemeContext.Provider value={value}>{children}</BrandThemeContext.Provider>;
};

export const useBrandTheme = () => {
  const context = useContext(BrandThemeContext);
  if (!context) {
    throw new Error("useBrandTheme must be used within a BrandThemeProvider");
  }
  return context;
};
