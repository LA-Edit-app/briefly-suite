import { useEffect, useMemo, useState } from "react";
import { Check, Paintbrush } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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

const sameColors = (a: ThemeColors, b: ThemeColors) => JSON.stringify(a) === JSON.stringify(b);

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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visibleThemes.map((theme) => {
          const selected = selection?.kind === "theme" && selection.id === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              aria-pressed={selected}
              onClick={() => pickTheme(theme.id, theme.colors)}
              className={cn(
                "flex flex-col gap-2 rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary",
                selected ? "border-primary ring-2 ring-ring" : "border-border",
              )}
            >
              <ThemeSwatches colors={theme.colors} />
              <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                {theme.name}
                {!theme.is_active && <Badge variant="secondary">Retired</Badge>}
                {selected && <Check className="ml-auto h-4 w-4 text-primary" aria-hidden />}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={selection?.kind === "custom"}
          onClick={pickCustom}
          className={cn(
            "flex flex-col gap-2 rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary",
            selection?.kind === "custom" ? "border-primary ring-2 ring-ring" : "border-border",
          )}
        >
          <ThemeSwatches colors={customColors} />
          <span className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Paintbrush className="h-4 w-4" aria-hidden />
            Custom
            {selection?.kind === "custom" && <Check className="ml-auto h-4 w-4 text-primary" aria-hidden />}
          </span>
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
