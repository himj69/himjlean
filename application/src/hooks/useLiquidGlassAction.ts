"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";

export type LiquidGlassNavigationMode = "push" | "replace";

export type LiquidGlassActionProps =
  | {
      href: string;
      onPress?: never;
      navigationMode?: LiquidGlassNavigationMode;
    }
  | {
      href?: never;
      onPress: () => void;
      navigationMode?: never;
    }
  | {
      href?: never;
      onPress?: never;
      navigationMode?: never;
    };

export default function useLiquidGlassAction({
  href,
  onPress,
  navigationMode = "push",
}: LiquidGlassActionProps) {
  const router = useRouter();

  const activate = useCallback(() => {
    if (onPress) {
      onPress();
      return;
    }

    if (href) {
      if (navigationMode === "replace") {
        router.replace(href);
      } else {
        router.push(href);
      }
    }
  }, [href, navigationMode, onPress, router]);

  return {
    activate,
    hasAction: Boolean(href || onPress),
  };
}
