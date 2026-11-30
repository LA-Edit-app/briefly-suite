import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ThemeColorEditor } from "@/components/themes/ThemeColorEditor";
import { useSaveBrandTheme } from "@/hooks/useBrandThemes";
import { FALLBACK_THEME_COLORS, type BrandTheme, type ThemeColors } from "@/lib/theme";

type Props = {
  /** `null` creates a new theme. */
  theme: BrandTheme | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const UNIQUE_VIOLATION = "23505";

/** Create or edit a ready-made theme (#48). Remount (with a `key`) per theme. */
export function ThemeSheet({ theme, open, onOpenChange }: Props) {
  const saveTheme = useSaveBrandTheme();
  const [name, setName] = useState(theme?.name ?? "");
  const [description, setDescription] = useState(theme?.description ?? "");
  const [sortOrder, setSortOrder] = useState(String(theme?.sort_order ?? 0));
  const [colors, setColors] = useState<ThemeColors>(theme?.colors ?? FALLBACK_THEME_COLORS);
  const [colorsValid, setColorsValid] = useState(true);

  const trimmedName = name.trim();
  const sort = Number.parseInt(sortOrder, 10);
  const canSave = trimmedName.length > 0 && colorsValid && Number.isFinite(sort) && !saveTheme.isPending;

  const save = () => {
    saveTheme.mutate(
      {
        ...(theme ? { id: theme.id } : {}),
        name: trimmedName,
        description: description.trim() || null,
        colors,
        sort_order: sort,
      },
      {
        onSuccess: () => {
          toast.success(theme ? "Theme updated" : "Theme created");
          onOpenChange(false);
        },
        onError: (err) =>
          toast.error(
            (err as { code?: string }).code === UNIQUE_VIOLATION
              ? "A theme with this name already exists"
              : "Couldn't save the theme. Please try again.",
          ),
      },
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader className="pb-4">
          <SheetTitle>{theme ? `Edit ${theme.name}` : "New theme"}</SheetTitle>
        </SheetHeader>
        <div className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="theme-name">Name</Label>
            <Input id="theme-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="theme-description">Description</Label>
            <Textarea
              id="theme-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="theme-sort">Sort order</Label>
            <Input
              id="theme-sort"
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-28"
            />
          </div>
          <ThemeColorEditor
            value={colors}
            onChange={(next, valid) => {
              setColors(next);
              setColorsValid(valid);
            }}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={!canSave}>
              {saveTheme.isPending ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
