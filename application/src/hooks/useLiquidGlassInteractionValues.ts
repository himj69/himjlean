"use client";

import { useMemo } from "react";
import { useMotionValue } from "motion/react";

export type NumericMotionValue = ReturnType<typeof useMotionValue<number>>;

export type LiquidGlassInteractionValues = {
  scale: NumericMotionValue;
  scaleX: NumericMotionValue;
  scaleY: NumericMotionValue;
  translateX: NumericMotionValue;
  translateY: NumericMotionValue;
  highlightOpacity: NumericMotionValue;
  zIndex: NumericMotionValue;
};

export default function useLiquidGlassInteractionValues(): LiquidGlassInteractionValues {
  const scale = useMotionValue(1);
  const scaleX = useMotionValue(1);
  const scaleY = useMotionValue(1);
  const translateX = useMotionValue(0);
  const translateY = useMotionValue(0);
  const highlightOpacity = useMotionValue(0);
  const zIndex = useMotionValue(0);

  return useMemo(
    () => ({
      scale,
      scaleX,
      scaleY,
      translateX,
      translateY,
      highlightOpacity,
      zIndex,
    }),
    [
      highlightOpacity,
      scale,
      scaleX,
      scaleY,
      translateX,
      translateY,
      zIndex,
    ],
  );
}
