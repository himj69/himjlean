"use client";

import {
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react";
import { motion } from "motion/react";

import GlassSurface, {
  type GlassSurfaceVariant,
} from "@/components/glass/GlassSurface";
import ActionIcon, {
  type ActionIconName,
} from "@/components/icons/ActionIcon";
import useLiquidGlassAction, {
  type LiquidGlassActionProps,
} from "@/hooks/useLiquidGlassAction";
import useLiquidGlassButtonAnimation from "@/hooks/useLiquidGlassButtonAnimation";

export type AnimatedButtonColors = {
  background?: string;
  text?: string;
  icon?: string;
  border?: string;
  highlight?: string;
};

export type AnimatedButtonProps = LiquidGlassActionProps & {
  label: string;
  compactLabel?: string;
  type?: ButtonHTMLAttributes<HTMLButtonElement>["type"];
  icon?: ActionIconName | ReactNode;
  accessibilityLabel?: string;
  disabled?: boolean;
  allowWideGesture?: boolean;
  variant?: GlassSurfaceVariant;
  colors?: AnimatedButtonColors;
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  borderRadius?: CSSProperties["borderRadius"];
  borderWidth?: number;
  blur?: number;
  surfaceOpacity?: number;
  gap?: CSSProperties["gap"];
  iconSize?: number;
  className?: string;
  surfaceClassName?: string;
  labelClassName?: string;
  style?: CSSProperties;
  surfaceStyle?: CSSProperties;
  labelStyle?: CSSProperties;
  "data-testid"?: string;
};

function defaultForeground(variant: GlassSurfaceVariant) {
  return variant === "cold" || variant === "white" || variant === "whiteOpaque"
    ? "#2f2c31"
    : "#fff8f8";
}

export function AnimatedButton({
  label,
  compactLabel,
  type = "button",
  icon = "arrow-up-right",
  accessibilityLabel = label,
  disabled = false,
  allowWideGesture = false,
  variant = "pink",
  colors = {},
  width,
  height = 56,
  borderRadius,
  borderWidth = 1,
  blur = 18,
  surfaceOpacity,
  gap,
  iconSize,
  className,
  surfaceClassName,
  labelClassName,
  style,
  surfaceStyle,
  labelStyle,
  href,
  onPress,
  navigationMode,
  "data-testid": testId,
}: AnimatedButtonProps) {
  const { activate, hasAction } = useLiquidGlassAction({
    href,
    onPress,
    navigationMode,
  } as LiquidGlassActionProps);
  const nativeActivation = type === "submit" || type === "reset";
  const isDisabled = disabled || (!hasAction && !nativeActivation);
  const measuredWidth = typeof width === "number" ? width : undefined;
  const { buttonProps, highlightStyle, visualStyle } =
    useLiquidGlassButtonAnimation({
      disabled: isDisabled,
      nativeActivation,
      onActivate: activate,
      width: measuredWidth,
      allowWideGesture,
    });

  const numericHeight = typeof height === "number" ? height : undefined;
  const resolvedRadius =
    borderRadius ?? (numericHeight === undefined ? 999 : numericHeight / 2);
  const resolvedGap =
    gap ?? (numericHeight !== undefined && numericHeight <= 52 ? 18 : 23);
  const resolvedIconSize =
    iconSize ?? (numericHeight !== undefined && numericHeight <= 52 ? 20 : 23);
  const textColor = colors.text ?? defaultForeground(variant);
  const renderedIcon =
    typeof icon === "string" &&
    (icon === "arrow-up-right" ||
      icon === "plus" ||
      icon === "shield-check") ? (
      <ActionIcon
        name={icon}
        size={resolvedIconSize}
        color={colors.icon ?? textColor}
      />
    ) : (
      icon
    );
  const buttonStyle: CSSProperties = {
    position: "relative",
    display: "inline-block",
    width,
    height,
    margin: 0,
    padding: 0,
    overflow: "visible",
    border: 0,
    background: "transparent",
    color: textColor,
    cursor: isDisabled ? "default" : "pointer",
    opacity: isDisabled ? 0.64 : 1,
    touchAction: "none",
    userSelect: "none",
    WebkitTapHighlightColor: "transparent",
    ...style,
  };

  return (
    <motion.button
      {...buttonProps}
      type={type}
      aria-label={accessibilityLabel}
      aria-disabled={isDisabled}
      disabled={isDisabled}
      className={className}
      data-testid={testId}
      style={buttonStyle}
    >
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: -8,
        }}
      />

      <motion.span
        className={surfaceClassName}
        aria-hidden="true"
        style={{
          position: "relative",
          display: "inline-block",
          width: "100%",
          height: "100%",
          ...visualStyle,
        }}
      >
        <GlassSurface
          as="span"
          variant={variant}
          tint={colors.background}
          opacity={surfaceOpacity}
          blur={blur}
          borderColor={colors.border}
          borderWidth={borderWidth}
          borderRadius={resolvedRadius}
          style={{
            display: "inline-flex",
            width: "100%",
            height: "100%",
            boxSizing: "border-box",
            alignItems: "center",
            justifyContent: "center",
            minWidth: width === undefined ? 172 : undefined,
            padding: "0 28px",
            ...surfaceStyle,
          }}
        >
          <motion.span
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: "inherit",
              backgroundColor:
                colors.highlight ?? "rgba(255, 255, 255, 0.2)",
              pointerEvents: "none",
              ...highlightStyle,
            }}
          />

          <span
            style={{
              position: "relative",
              zIndex: 1,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: resolvedGap,
              whiteSpace: "nowrap",
              pointerEvents: "none",
            }}
          >
            <span
              className={labelClassName}
              style={{
                color: textColor,
                fontSize:
                  numericHeight !== undefined && numericHeight <= 52 ? 16 : 18,
                fontWeight: 500,
                lineHeight: 1,
                ...labelStyle,
              }}
            >
              {compactLabel ? (
                <>
                  <span className="animated-button-label-full">{label}</span>
                  <span className="animated-button-label-compact">
                    {compactLabel}
                  </span>
                </>
              ) : (
                label
              )}
            </span>
            {renderedIcon === null || renderedIcon === false ? null : (
              <span
                aria-hidden="true"
                style={{
                  display: "inline-flex",
                  color: colors.icon ?? textColor,
                  flex: "none",
                }}
              >
                {renderedIcon}
              </span>
            )}
          </span>
        </GlassSurface>
      </motion.span>
    </motion.button>
  );
}

export default AnimatedButton;
