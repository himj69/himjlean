import {
  createElement,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from "react";

export type GlassSurfaceVariant =
  | "dark"
  | "pink"
  | "cold"
  | "white"
  | "whiteOpaque";

export type GlassSurfaceElement =
  | "article"
  | "div"
  | "header"
  | "nav"
  | "section"
  | "span";

type GlassPreset = {
  borderColor: string;
  opacity: number;
  shadow: string;
  tint: string;
};

const GLASS_PRESETS: Record<GlassSurfaceVariant, GlassPreset> = {
  dark: {
    tint: "#57575e",
    opacity: 0.72,
    borderColor: "rgba(255, 163, 181, 0.28)",
    shadow: "0 18px 48px rgba(18, 17, 21, 0.22)",
  },
  pink: {
    tint: "#d78f91",
    opacity: 0.76,
    borderColor: "rgba(255, 221, 226, 0.36)",
    shadow: "0 18px 48px rgba(92, 45, 54, 0.2)",
  },
  cold: {
    tint: "#fbfbff",
    opacity: 0.24,
    borderColor: "rgba(255, 255, 255, 0.52)",
    shadow: "0 18px 54px rgba(26, 24, 31, 0.14)",
  },
  white: {
    tint: "#f7f7fa",
    opacity: 0.88,
    borderColor: "rgba(255, 255, 255, 0.64)",
    shadow: "0 16px 46px rgba(26, 24, 31, 0.13)",
  },
  whiteOpaque: {
    tint: "#f7f7fa",
    opacity: 0.88,
    borderColor: "rgba(255, 255, 255, 0.64)",
    shadow: "0 16px 46px rgba(26, 24, 31, 0.13)",
  },
};

export type GlassSurfaceProps = Omit<
  HTMLAttributes<HTMLElement>,
  "children" | "color"
> & {
  as?: GlassSurfaceElement;
  variant?: GlassSurfaceVariant;
  tint?: string;
  opacity?: number;
  blur?: number;
  saturation?: number;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: CSSProperties["borderRadius"];
  shadow?: string;
  children?: ReactNode;
};

function clampUnitInterval(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function getGlassSurfaceStyle({
  variant = "dark",
  tint,
  opacity,
  blur = 22,
  saturation = 1.22,
  borderColor,
  borderWidth = 1,
  borderRadius = 28,
  shadow,
}: Pick<
  GlassSurfaceProps,
  | "variant"
  | "tint"
  | "opacity"
  | "blur"
  | "saturation"
  | "borderColor"
  | "borderWidth"
  | "borderRadius"
  | "shadow"
> = {}): CSSProperties {
  const preset = GLASS_PRESETS[variant];
  const resolvedTint = tint ?? preset.tint;
  const resolvedOpacity = clampUnitInterval(
    opacity ?? (tint === undefined ? preset.opacity : 1),
  );
  const tintPercentage = Math.round(resolvedOpacity * 10000) / 100;
  const filter = `blur(${Math.max(0, blur)}px) saturate(${Math.max(
    0,
    saturation,
  )})`;

  return {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    background: `linear-gradient(135deg, rgba(255, 255, 255, 0.2), rgba(255, 255, 255, 0.035) 48%, rgba(255, 255, 255, 0.1)), color-mix(in srgb, ${resolvedTint} ${tintPercentage}%, transparent)`,
    borderColor: borderColor ?? preset.borderColor,
    borderStyle: "solid",
    borderWidth,
    borderRadius,
    boxShadow: shadow ?? preset.shadow,
    backdropFilter: filter,
    WebkitBackdropFilter: filter,
  };
}

export function GlassSurface({
  as = "div",
  variant = "dark",
  tint,
  opacity,
  blur,
  saturation,
  borderColor,
  borderWidth,
  borderRadius,
  shadow,
  className,
  style,
  children,
  ...htmlProps
}: GlassSurfaceProps) {
  return createElement(
    as,
    {
      ...htmlProps,
      className,
      style: {
        ...getGlassSurfaceStyle({
          variant,
          tint,
          opacity,
          blur,
          saturation,
          borderColor,
          borderWidth,
          borderRadius,
          shadow,
        }),
        ...style,
      },
    },
    children,
  );
}

export default GlassSurface;
