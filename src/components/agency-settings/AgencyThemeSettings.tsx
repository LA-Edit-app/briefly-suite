import { useEffect, useMemo, useState } from "react";
import { Paintbrush } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ThemeColorEditor } from "@/components/themes/ThemeColorEditor";
import { ThemeSwatches } from "@/components/themes/ThemeSwatches";
import { useBrandTheme } from "@/context/BrandThemeContext";
import { useBrandThemes, useUpdateAgencyTheme } from "@/hooks/useBrandThemes";
import { cn } from "@/lib/utils";
import { isThemeColors, type ThemeColors } from "@/lib/theme";

type Selection = { kind: "theme"; id: string } | { kind: "custom" };

type Props = {
  agency: { id: string; theme_id: string | null; custom_theme: unknown };
};

const CHIP =
  "inline-flex h-8 items-center gap-2 rounded-full border bg-card px-3 text-sm text-foreground transition-colors hover:border-primary";
const CHIP_SELECTED = "border-2 border-primary";

const sameColors =(a: ThemeColors, b: ThemeColors) => JSON.stringify(a) === JSON.stringify(b);

/** Appearance section of Agency settings (#48): pick a ready-made theme or set custom colours. */
export function AgencyThemeSettings({ agency }: Props) {
  const { data: themes = [] } = useBrandThemes();
  const { previewTheme, savedColors, appliedColors } = useBrandTheme();
  const updateTheme = useUpdateAgencyTheme();

  const savedCustom = isThemeColors(agency.custom_theme) ? agency.custom_theme : null;
  const savedSelection = useMemo<Selection | null>(() => {
    if (savedCustom) return { kind: "custom" };
    const current = themes.find((t) => t.id === agency.theme_id) ?? themes.find((t) => t.is_default);
    return current ? { kind: "theme", id: current.id } : null;
  }, [savedCustom, themes, agency.theme_id]);

  const [picked, setPicked] = useState<Selection | null>(null);
  const [custom, setCustom] = useState<ThemeColors | null>(null);
  const [customValid, setCustomValid] = useState(true);
  // Bumped to restart the colour editor from fresh values.
  const [editorKey, setEditorKey] = useState(0);

  const selection = picked ?? savedSelection;
  const customColors = custom ?? savedCustom ?? savedColors;

  // Themes shown: active ones, plus a retired one this agency still uses.
  const visibleThemes = themes.filter((t) => t.is_active || t.id === agency.theme_id);

  useEffect(() => () => previewTheme(null), [previewTheme]);

  const pickTheme = (id: string, colors: ThemeColors) => {
    setPicked({ kind: "theme", id });
    previewTheme(colors);
  };

  const pickCustom = () => {
    // Start from what's on screen (e.g. a theme being previewed), unless custom colours were already edited.
    const start = custom ?? appliedColors;
    setPicked({ kind: "custom" });
    setCustom(start);
    setCustomValid(true);
    setEditorKey((k) => k + 1);
    previewTheme(start);
  };

  const editCustom = (next: ThemeColors, valid: boolean) => {
    setCustom(next);
    setCustomValid(valid);
    previewTheme(next);
  };

  const reset = () => {
    setPicked(null);
    setCustom(null);
    setCustomValid(true);
    setEditorKey((k) => k + 1);
    previewTheme(null);
  };

  const changed =
    selection?.kind === "custom"
      ? savedSelection?.kind !== "custom" || !savedCustom || !sameColors(customColors, savedCustom)
      : selection?.kind === "theme" && (savedSelection?.kind !== "theme" || savedSelection.id !== selection.id);

  const canSave = changed && (selection?.kind !== "custom" || customValid) && !updateTheme.isPending;

  const save = () => {
    if (!selection) return;
    const payload =
      selection.kind === "custom"
        ? { agencyId: agency.id, themeId: null, customTheme: customColors }
        : { agencyId: agency.id, themeId: selection.id, customTheme: null };
    updateTheme.mutate(payload, {
      onSuccess: () => {
        toast.success("Theme saved");
        setPicked(null);
        setCustom(null);
        previewTheme(null);
      },
      onError: () => toast.error("Couldn't save the theme. Please try again."),
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-semibold text-foreground">Appearance</h4>
        <p className="text-sm text-muted-foreground">Colours everyone in your agency sees.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {visibleThemes.map((theme) => {
          const selected = selection?.kind === "theme" && selection.id === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              aria-pressed={selected}
              onClick={() => pickTheme(theme.id, theme.colors)}
              className={cn(CHIP, selected ? CHIP_SELECTED : "border-border")}
            >
              <ThemeSwatches colors={theme.colors} />
              {theme.name}
              {!theme.is_active && <span className="text-xs text-muted-foreground">Retired</span>}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={selection?.kind === "custom"}
          onClick={pickCustom}
          className={cn(CHIP, selection?.kind === "custom" ? CHIP_SELECTED : "border-border")}
        >
          <Paintbrush className="h-3.5 w-3.5" aria-hidden />
          Custom
        </button>
      </div>

      {selection?.kind === "custom" && (
        <ThemeColorEditor key={editorKey} value={customColors} onChange={editCustom} />
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={reset} disabled={!changed}>
          Reset
        </Button>
        <Button onClick={save} disabled={!canSave}>
          {updateTheme.isPending ? "Saving..." : "Save theme"}
        </Button>
      </div>
    </div>
  );
}
