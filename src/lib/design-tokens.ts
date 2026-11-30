/**
 * Colour tokens, mirrored in src/app/globals.css (tests/unit/contrast.test.ts checks both the
 * contrast of every pair and that the CSS still matches). Edit both together.
 */
export type Palette = Record<string, string>;

export const LIGHT: Palette = {
  bg: "#f7f6f2",
  surface: "#ffffff",
  border: "#d6d1c4",
  "border-strong": "#6b7785",
  text: "#10243a",
  "text-muted": "#475669",
  primary: "#0b6b63",
  "primary-hover": "#084f49",
  "primary-foreground": "#ffffff",
  success: "#e1f1e6",
  "success-foreground": "#14532d",
  warning: "#fcefcf",
  "warning-foreground": "#633d00",
  danger: "#f8e1dc",
  "danger-foreground": "#7a1f12",
  info: "#e3e9f1",
  "info-foreground": "#1d3a5c",
  "focus-ring": "#10243a",
};

export const DARK: Palette = {
  bg: "#0e1a28",
  surface: "#15263a",
  border: "#2c4058",
  "border-strong": "#8a98a8",
  text: "#eef1f4",
  "text-muted": "#b4bfcc",
  primary: "#5fd0c3",
  "primary-hover": "#8be0d6",
  "primary-foreground": "#06231f",
  success: "#12361f",
  "success-foreground": "#b7e8c7",
  warning: "#3d2c05",
  "warning-foreground": "#f6d98a",
  danger: "#4a1a14",
  "danger-foreground": "#f5c2ba",
  info: "#1a2f48",
  "info-foreground": "#c3d6ee",
  "focus-ring": "#eef1f4",
};

/** [foreground token, background token, minimum ratio]: 4.5 for text, 3 for UI components. */
export const PAIRS: ReadonlyArray<readonly [string, string, number]> = [
  ["text", "bg", 4.5],
  ["text", "surface", 4.5],
  ["text-muted", "bg", 4.5],
  ["text-muted", "surface", 4.5],
  ["primary-foreground", "primary", 4.5],
  ["primary-foreground", "primary-hover", 4.5],
  ["primary", "bg", 4.5], // links and ghost buttons
  ["primary", "surface", 4.5],
  ["success-foreground", "success", 4.5],
  ["warning-foreground", "warning", 4.5],
  ["danger-foreground", "danger", 4.5],
  ["info-foreground", "info", 4.5],
  ["danger-foreground", "surface", 4.5], // error text on cards
  ["border-strong", "bg", 3], // input outlines
  ["border-strong", "surface", 3],
  ["focus-ring", "bg", 3],
  ["focus-ring", "surface", 3],
];

const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
