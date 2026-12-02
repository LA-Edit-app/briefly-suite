import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  THEME_COLOR_KEYS,
  THEME_COLOR_LABELS,
  contrastWarnings,
  normalizeHex,
  type ThemeColorKey,
  type ThemeColors,
} from "@/lib/theme";

const L = THEME_COLOR_LABELS;

/** Readability warnings in the words the admin sees on screen. */
const WARNING_TEXT: Record<string, string> = {
  "text/background": `${L.text} on ${L.background}`,
  "text/card": `${L.text} on ${L.card}`,
  "text/selected_nav": `${L.text} on ${L.selected_nav}`,
  "button text/primary": `Button text on ${L.primary}`,
};

const INVALID_HEX_MESSAGE = "Use a 6-digit hex colour, like #C99520";

type Props = {
  value: ThemeColors;
  /** `valid` is false while any hex field holds text that isn't a colour; `next` then keeps the last valid colours. */
  onChange: (next: ThemeColors, valid: boolean) => void;
};

/**
 * Edits the 6 theme colours (#48). Remount it (with a `key`) to start again from a different `value`.
 */
export function ThemeColorEditor({ value, onChange }: Props) {
  // Text typed into a hex field that isn't a valid colour yet.
  const [drafts, setDrafts] = useState<Partial<Record<ThemeColorKey, string>>>({});

  const update = (key: ThemeColorKey, raw: string) => {
    const hex = normalizeHex(raw);
    const nextDrafts = { ...drafts };
    if (hex) delete nextDrafts[key];
    else nextDrafts[key] = raw;
    setDrafts(nextDrafts);
    onChange(hex ? { ...value, [key]: hex } : value, Object.keys(nextDrafts).length === 0);
  };

  const warnings = contrastWarnings(value);

  return (
    <div className="space-y-3">
      {THEME_COLOR_KEYS.map((key) => {
        const label = THEME_COLOR_LABELS[key];
        const draft = drafts[key];
        const inputId = `theme-color-${key}`;
        const errorId = `${inputId}-error`;
        const invalid = draft !== undefined;
        return (
          <div key={key} className="space-y-1">
            <div className="flex items-center gap-3">
              <Label htmlFor={inputId} className="flex-1 text-sm font-normal text-foreground">
                {label}
              </Label>
              <input
                type="color"
                aria-label={`${label} colour`}
                value={value[key].toLowerCase()}
                onChange={(e) => update(key, e.target.value)}
                className="h-9 w-10 cursor-pointer rounded-md border border-border bg-card p-1"
              />
              <Input
                id={inputId}
                aria-label={`${label} hex`}
                aria-invalid={invalid}
                aria-describedby={invalid ? errorId : undefined}
                value={draft ?? value[key]}
                onChange={(e) => update(key, e.target.value)}
                className="w-28 font-mono uppercase aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:ring-destructive"
                maxLength={7}
              />
            </div>
            {invalid && (
              <p id={errorId} className="text-right text-xs text-destructive">
                {INVALID_HEX_MESSAGE}
              </p>
            )}
          </div>
        );
      })}
      {warnings.length > 0 && (
        <div role="status" className="space-y-1 rounded-md border border-border bg-muted p-3 text-sm text-foreground">
          {warnings.map((w) => (
            <p key={w.pair} className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-foreground" aria-hidden />
              {WARNING_TEXT[w.pair] ?? w.pair} may be hard to read ({w.ratio}:1)
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
