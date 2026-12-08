/**
 * Design System colours for the generated Open Graph image. ImageResponse cannot read CSS
 * variables, so the values are copied from `src/styles/tokens.css`; a test keeps them in sync.
 */
export const OG_COLORS = {
  navy900: "#0f1a29",
  accentSoft: "#aecae5",
  textOnDark: "#ffffff",
  textOnDarkMuted: "#c9d1dc",
} as const;

/** The token each colour above is copied from. */
export const OG_COLOR_TOKENS: Record<keyof typeof OG_COLORS, string> = {
  navy900: "--color-navy-900",
  accentSoft: "--color-accent-soft",
  textOnDark: "--color-text-on-dark",
  textOnDarkMuted: "--color-text-on-dark-muted",
};
