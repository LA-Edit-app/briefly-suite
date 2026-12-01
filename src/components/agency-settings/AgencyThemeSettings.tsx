import { useEffect, useMemo, useState } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ThemeColorEditor } from "@/components/themes/ThemeColorEditor";
import { ThemeSwatches } from "@/components/themes/ThemeSwatches";
import { useBrandTheme } from "@/context/BrandThemeContext";
import {
  useBrandThemes,
  useDeleteAgencyTheme,
  useSaveAgencyTheme,
  useUpdateAgencyTheme,
} from "@/hooks/useBrandThemes";
import { cn } from "@/lib/utils";
import type { BrandTheme, ThemeColors } from "@/lib/theme";

type Props = {
  agency: { id: string; theme_id: string | null };
};

/** What the colour editor is working on, if it's open. */
type Draft = { themeId: string | null; name: string; colors: ThemeColors; valid: boolean };

const CHIP =
  "inline-flex h-8 items-center gap-2 rounded-full border bg-card px-3 text-sm text-foreground transition-colors hover:border-primary";
const CHIP_SELECTED = "border-2 border-primary";
const ICON_BUTTON =
  "inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground";

const UNIQUE_VIOLATION = "23505";

/**
 * Appearance section of Agency settings (#48): pick a built-in theme, or
 * create, edit and delete the agency's own themes.
 */
export function AgencyThemeSettings({ agency }: Props) {
  const { data: themes = [] } = useBrandThemes();
  const { previewTheme, appliedColors } = useBrandTheme();
  const updateTheme = useUpdateAgencyTheme();
  const saveTheme = useSaveAgencyTheme();
  const deleteTheme = useDeleteAgencyTheme();

  const savedId = useMemo(
    () => (themes.find((t) => t.id === agency.theme_id) ?? themes.find((t) => t.is_default))?.id ?? null,
    [themes, agency.theme_id],
  );

  const [pickedId, setPickedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Bumped to restart the colour editor from fresh values.
  const [editorKey, setEditorKey] = useState(0);
  const [deleting, setDeleting] = useState<BrandTheme | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedId = draft ? draft.themeId : (pickedId ?? savedId);
  const builtIns = themes.filter((t) => t.agency_id === null && (t.is_active || t.id === agency.theme_id));
  const own = themes.filter((t) => t.agency_id === agency.id);

  useEffect(() => () => previewTheme(null), [previewTheme]);

  const pick = (theme: BrandTheme) => {
    setDraft(null);
    setPickedId(theme.id);
    previewTheme(theme.colors);
  };

  const openEditor = (next: Draft) => {
    setDraft(next);
    setEditorKey((k) => k + 1);
    previewTheme(next.colors);
  };

  const startNew = () => openEditor({ themeId: null, name: "", colors: appliedColors, valid: true });
  const startEdit = (theme: BrandTheme) =>
    openEditor({ themeId: theme.id, name: theme.name, colors: theme.colors, valid: true });

  const reset = () => {
    setPickedId(null);
    setDraft(null);
    previewTheme(null);
  };

  const changed = draft !== null || (pickedId !== null && pickedId !== savedId);
  const draftReady = !draft || (draft.valid && draft.name.trim().length > 0);
  const canSave = changed && draftReady && !busy;

  const save = async () => {
    setBusy(true);
    try {
      let themeId = pickedId ?? savedId;
      if (draft) {
        themeId = await saveTheme.mutateAsync({
          ...(draft.themeId ? { id: draft.themeId } : {}),
          agencyId: agency.id,
          name: draft.name.trim(),
          colors: draft.colors,
        });
      }
      if (themeId) await updateTheme.mutateAsync({ agencyId: agency.id, themeId });
      toast.success("Theme saved");
      reset();
    } catch (err) {
      toast.error(
        (err as { code?: string }).code === UNIQUE_VIOLATION
          ? "You already have a theme with this name"
          : "Couldn't save the theme. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const theme = deleting;
    setDeleting(null);
    try {
      await deleteTheme.mutateAsync({ id: theme.id });
      toast.success(`${theme.name} deleted`);
      if (pickedId === theme.id || draft?.themeId === theme.id) reset();
    } catch {
      toast.error("Couldn't delete the theme. Try again.");
    }
  };

  const themeChip = (theme: BrandTheme) => (
    <button
      type="button"
      aria-pressed={selectedId === theme.id}
      onClick={() => pick(theme)}
      className={cn(CHIP, selectedId === theme.id ? CHIP_SELECTED : "border-border")}
    >
      <ThemeSwatches colors={theme.colors} />
      {theme.name}
      {!theme.is_active && <span className="text-xs text-muted-foreground">Retired</span>}
    </button>
  );

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-semibold text-foreground">Appearance</h4>
        <p className="text-sm text-muted-foreground">Colours everyone in your agency sees.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {builtIns.map((theme) => (
          <span key={theme.id}>{themeChip(theme)}</span>
        ))}
        {own.map((theme) => (
          <span key={theme.id} className="inline-flex items-center gap-0.5">
            {themeChip(theme)}
            <button type="button" aria-label={`Edit ${theme.name}`} onClick={() => startEdit(theme)} className={ICON_BUTTON}>
              <Pencil className="h-3.5 w-3.5" aria-hidden />
            </button>
            <button
              type="button"
              aria-label={`Delete ${theme.name}`}
              onClick={() => setDeleting(theme)}
              className={ICON_BUTTON}
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </span>
        ))}
        <button
          type="button"
          aria-pressed={draft !== null && draft.themeId === null}
          onClick={startNew}
          className={cn(CHIP, "border-dashed", draft && draft.themeId === null ? CHIP_SELECTED : "border-border")}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          New theme
        </button>
      </div>

      {draft && (
        <div className="space-y-3 rounded-lg border border-border p-4">
          <div className="flex items-center gap-3">
            <Label htmlFor="agency-theme-name" className="flex-1 text-sm font-normal text-foreground">
              Theme name
            </Label>
            <Input
              id="agency-theme-name"
              aria-label="Theme name"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Summer campaign"
              className="w-56"
              maxLength={60}
            />
          </div>
          <ThemeColorEditor
            key={editorKey}
            value={draft.colors}
            onChange={(colors, valid) => {
              setDraft({ ...draft, colors, valid });
              previewTheme(colors);
            }}
          />
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={reset} disabled={!changed}>
          Reset
        </Button>
        <Button onClick={save} disabled={!canSave}>
          {busy ? "Saving..." : "Save theme"}
        </Button>
      </div>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This can't be undone. If your agency is using this theme, it goes back to the default theme.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
