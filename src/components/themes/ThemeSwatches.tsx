import { THEME_COLOR_LABELS, type ThemeColorKey, type ThemeColors } from "@/lib/theme";

/** The colours that tell themes apart, shown on each theme chip. */
const CHIP_KEYS: ThemeColorKey[] = ["text", "primary", "selected_nav"];

/** A small strip of a theme's main colours (#48). */
export function ThemeSwatches({ colors }: { colors: ThemeColors }) {
  return (
    <span className="inline-flex overflow-hidden rounded border border-border" aria-hidden>
      {CHIP_KEYS.map((key) => (
        <span
          key={key}
          title={THEME_COLOR_LABELS[key]}
          className="h-3.5 w-2.5"
          style={{ backgroundColor: colors[key] }}
        />
      ))}
    </span>
  );
}
