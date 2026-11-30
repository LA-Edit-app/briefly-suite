import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeSwatches } from "@/components/themes/ThemeSwatches";
import {
  useBrandThemeUsage,
  useBrandThemes,
  useSetBrandThemeActive,
  useSetDefaultBrandTheme,
} from "@/hooks/useBrandThemes";
import type { BrandTheme } from "@/lib/theme";
import { ThemeSheet } from "./ThemeSheet";

const usageLabel = (n: number) => `Used by ${n} ${n === 1 ? "agency" : "agencies"}`;

/** Platform Admin: manage the ready-made themes agencies can pick (#48). */
export function ThemesTab() {
  const { data: themes = [], isPending } = useBrandThemes();
  const { data: usage = {} } = useBrandThemeUsage();
  const setDefault = useSetDefaultBrandTheme();
  const setActive = useSetBrandThemeActive();

  // `undefined` = sheet closed, `null` = new theme.
  const [editing, setEditing] = useState<BrandTheme | null | undefined>(undefined);
  const [sheetKey, setSheetKey] = useState(0);

  const openSheet = (theme: BrandTheme | null) => {
    setSheetKey((k) => k + 1);
    setEditing(theme);
  };

  const onError = (err: Error) => toast.error(err.message || "Something went wrong. Please try again.");

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Themes</CardTitle>
        <Button size="sm" onClick={() => openSheet(null)} className="gap-1.5">
          <Plus className="h-4 w-4" /> New theme
        </Button>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {themes.map((theme) => (
              <li key={theme.id} data-theme-row className="flex flex-wrap items-center gap-3 py-3">
                <ThemeSwatches colors={theme.colors} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{theme.name}</span>
                    {theme.is_default && <Badge>Default</Badge>}
                    {!theme.is_active && <Badge variant="secondary">Retired</Badge>}
                  </div>
                  {theme.description && <p className="text-sm text-muted-foreground">{theme.description}</p>}
                  <p className="text-xs text-muted-foreground">{usageLabel(usage[theme.id] ?? 0)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => openSheet(theme)}>
                    Edit
                  </Button>
                  {!theme.is_default && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={setDefault.isPending}
                      onClick={() =>
                        setDefault.mutate(
                          { id: theme.id },
                          { onSuccess: () => toast.success(`${theme.name} is now the default`), onError },
                        )
                      }
                    >
                      Make default
                    </Button>
                  )}
                  {!theme.is_default && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={setActive.isPending}
                      onClick={() =>
                        setActive.mutate(
                          { id: theme.id, is_active: !theme.is_active },
                          {
                            onSuccess: () =>
                              toast.success(theme.is_active ? `${theme.name} retired` : `${theme.name} restored`),
                            onError,
                          },
                        )
                      }
                    >
                      {theme.is_active ? "Retire" : "Restore"}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {editing !== undefined && (
        <ThemeSheet
          key={sheetKey}
          theme={editing}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(undefined);
          }}
        />
      )}
    </Card>
  );
}
