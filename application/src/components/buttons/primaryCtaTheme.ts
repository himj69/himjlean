import type { CSSProperties } from "react";

import type { AnimatedButtonColors } from "./AnimatedButton";

export type PrimaryCtaTheme = {
  colors: AnimatedButtonColors;
  labelStyle: CSSProperties;
};

export const PRIMARY_CTA_THEME ={
  colors: {
    background: "var(--color-primary-cta-background)",
    text: "var(--color-primary-cta-foreground)",
    icon: "var(--color-primary-cta-foreground)",
    border: "var(--color-primary-cta-border)",
    highlight: "var(--color-primary-cta-highlight)",
  },
  labelStyle: {
    fontSize:"var(--primary-cta-font-size)",
    fontWeight: 500,
  },
} satisfies PrimaryCtaTheme;

export const LANDING_PRIMARY_CTA_THEME = {
    colors: {
      background: "var(--color-landing-primary-background)",
      text: "var(--color-landing-primary-foreground)",
      icon: "var(--color-landing-primary-foreground)",
      border: "var(--color-landing-primary-border)",
      highlight: "var(--color-landing-primary-highlight)",
    },
    labelStyle: {
      fontSize: "var(--primary-cta-font-size)",
      fontWeight: 500,
    },
} satisfies PrimaryCtaTheme;

export const LANDING_SECONDARY_CTA_THEME = {
    colors: {
      background: "var(--color-landing-secondary-background)",
      text: "var(--color-landing-secondary-foreground)",
      icon: "var(--color-landing-secondary-foreground)",
      border: "var(--color-landing-secondary-border)",
      highlight: "var(--color-landing-secondary-highlight)",
    },
    labelStyle: {
      fontSize: "var(--primary-cta-font-size)",
      fontWeight: 500,
    },
} satisfies PrimaryCtaTheme;
