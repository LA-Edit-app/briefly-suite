import { cn } from "@/lib/utils";
import { THEME_COLOR_KEYS, THEME_COLOR_LABELS, type ThemeColors } from "@/lib/theme";

/** A strip of a theme's 6 colours (#48). */
export function ThemeSwatches({ colors, size = "md" }: { colors: ThemeColors; size?: "sm" | "md" }) {
  return (
    <div className="flex overflow-hidden rounded-md border border-border" aria-hidden>
      {THEME_COLOR_KEYS.map((key) => (
        <span
          key={key}
          title={THEME_COLOR_LABELS[key]}
          className={cn(size === "sm" ? "h-4 w-4" : "h-6 w-6")}
          style={{ backgroundColor: colors[key] }}
        />
      ))}
    </div>
  );
}
