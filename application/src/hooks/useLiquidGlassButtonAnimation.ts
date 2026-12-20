"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type FocusEventHandler,
  type KeyboardEventHandler,
  type MouseEventHandler,
  type PointerEventHandler,
} from "react";
import {
  animate,
  useMotionTemplate,
  useReducedMotion,
  type MotionStyle,
} from "motion/react";

import useLiquidGlassInteractionValues, {
  type NumericMotionValue,
} from "@/hooks/useLiquidGlassInteractionValues";

export type UseLiquidGlassButtonAnimationOptions = {
  disabled: boolean;
  onActivate: () => void;
  nativeActivation?: boolean;
  width?: number;
  allowWideGesture?: boolean;
};

export const LIQUID_GLASS_BUTTON_MOTION = {
  activeZIndexOffset: 999,
  axisStretch: 0.1,
  beginDuration: 300,
  endDuration: 1500,
  highlightEndDuration: 1000,
  hitSlop: 8,
  panActivationOffset: 5,
  pressedScale: 1.15,
  rubberBandDivisor: 80,
  tapMaxDuration: 300000,
  translationDivisor: 20,
  translationMultiplier: 6,
  wideButtonThreshold: 300,
} as const;

const EASE = [0.25, 0.1, 0.25, 1] as const;
const HIGHLIGHT_EASE = [0.16, 1, 0.3, 1] as const;

export function elasticReturn(progress: number) {
  if (progress === 0 || progress === 1) {
    return progress;
  }

  const c4 = (2 * Math.PI) / 4;
  return (
    2 ** (-10 * progress) *
      Math.sin((10 * progress - 0.75) * c4) +
    1
  );
}

export function rubberBandFactor(drag: number) {
  const raw = Math.abs(drag) / LIQUID_GLASS_BUTTON_MOTION.rubberBandDivisor;
  return Math.log(1 + 2 * raw) / Math.log(3);
}

export function rubberBandTranslation(drag: number) {
  return (
    Math.sign(drag) *
    Math.log(
      1 + Math.abs(drag) / LIQUID_GLASS_BUTTON_MOTION.translationDivisor,
    ) *
    LIQUID_GLASS_BUTTON_MOTION.translationMultiplier
  );
}

function normalizedActivationKey(key: string) {
  if (key === "Enter") {
    return "Enter" as const;
  }

  if (key === " " || key === "Spacebar") {
    return "Space" as const;
  }

  return null;
}

export default function useLiquidGlassButtonAnimation({
  disabled,
  onActivate,
  nativeActivation = false,
  width,
  allowWideGesture = false,
}: UseLiquidGlassButtonAnimationOptions) {
  const interaction = useLiquidGlassInteractionValues();
  const reduceMotion = Boolean(useReducedMotion());
  const activeKeyboardKey = useRef<"Enter" | "Space" | null>(null);
  const activePointerId = useRef<number | null>(null);
  const pointerOrigin = useRef({ x: 0, y: 0 });
  const pointerStartTime = useRef(0);
  const panActive = useRef(false);
  const panAllowed = useRef(false);
  const suppressClick = useRef(false);
  const clickResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const zIndexResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const transform = useMotionTemplate`translateX(${interaction.translateX}px) translateY(${interaction.translateY}px) scale(${interaction.scale}) scaleX(${interaction.scaleX}) scaleY(${interaction.scaleY})`;

  const animateValue = useCallback(
    (
      value: NumericMotionValue,
      target: number,
      duration: number,
      ease:
        | ((progress: number) => number)
        | readonly [number, number, number, number],
    ) => {
      value.stop();

      if (reduceMotion || duration === 0) {
        value.set(target);
        return;
      }

      animate(value, target, {
        duration: duration / 1000,
        ease,
      });
    },
    [reduceMotion],
  );

  const clearZIndexReset = useCallback(() => {
    if (zIndexResetTimer.current !== null) {
      clearTimeout(zIndexResetTimer.current);
      zIndexResetTimer.current = null;
    }
  }, []);

  const beginInteraction = useCallback(() => {
    clearZIndexReset();
    interaction.zIndex.stop();
    interaction.zIndex.set(LIQUID_GLASS_BUTTON_MOTION.activeZIndexOffset);
    animateValue(
      interaction.scale,
      LIQUID_GLASS_BUTTON_MOTION.pressedScale,
      LIQUID_GLASS_BUTTON_MOTION.beginDuration,
      EASE,
    );
  }, [animateValue, clearZIndexReset, interaction]);

  const endInteraction = useCallback(() => {
    animateValue(
      interaction.scale,
      1,
      LIQUID_GLASS_BUTTON_MOTION.endDuration,
      elasticReturn,
    );
    clearZIndexReset();

    if (reduceMotion) {
      interaction.zIndex.set(0);
      return;
    }

    zIndexResetTimer.current = setTimeout(() => {
      interaction.zIndex.set(0);
      zIndexResetTimer.current = null;
    }, LIQUID_GLASS_BUTTON_MOTION.endDuration);
  }, [animateValue, clearZIndexReset, interaction, reduceMotion]);

  const beginPressOpacity = useCallback(() => {
    animateValue(
      interaction.highlightOpacity,
      1,
      LIQUID_GLASS_BUTTON_MOTION.beginDuration,
      EASE,
    );
  }, [animateValue, interaction]);

  const endPressOpacity = useCallback(() => {
    animateValue(
      interaction.highlightOpacity,
      0,
      LIQUID_GLASS_BUTTON_MOTION.highlightEndDuration,
      HIGHLIGHT_EASE,
    );
  }, [animateValue, interaction]);

  const resetPan = useCallback(() => {
    animateValue(
      interaction.scaleX,
      1,
      LIQUID_GLASS_BUTTON_MOTION.endDuration,
      elasticReturn,
    );
    animateValue(
      interaction.scaleY,
      1,
      LIQUID_GLASS_BUTTON_MOTION.endDuration,
      elasticReturn,
    );
    animateValue(
      interaction.translateX,
      0,
      LIQUID_GLASS_BUTTON_MOTION.endDuration,
      elasticReturn,
    );
    animateValue(
      interaction.translateY,
      0,
      LIQUID_GLASS_BUTTON_MOTION.endDuration,
      elasticReturn,
    );
  }, [animateValue, interaction]);

  const resetClickSuppression = useCallback(() => {
    suppressClick.current = false;
    if (clickResetTimer.current !== null) {
      clearTimeout(clickResetTimer.current);
      clickResetTimer.current = null;
    }
  }, []);

  const suppressImmediateClick = useCallback(() => {
    resetClickSuppression();
    suppressClick.current = true;
    clickResetTimer.current = setTimeout(() => {
      suppressClick.current = false;
      clickResetTimer.current = null;
    }, 0);
  }, [resetClickSuppression]);

  const finishPointerInteraction = useCallback(
    (cancelled: boolean) => {
      if (activePointerId.current === null) {
        return;
      }

      const wasPan = panActive.current;
      activePointerId.current = null;
      panActive.current = false;
      panAllowed.current = false;

      if (!wasPan) {
        endInteraction();
      } else {
        resetPan();
      }

      endPressOpacity();

      if (cancelled || wasPan) {
        suppressImmediateClick();
      }
    }, [endInteraction, endPressOpacity, resetPan, suppressImmediateClick],
  );

  const handlePointerDown = useCallback<PointerEventHandler<HTMLElement>>(
    (event) => {
      if (
        disabled ||
        !event.isPrimary ||
        event.button !== 0 ||
        activePointerId.current !== null
      ) {
        return;
      }

      resetClickSuppression();
      activePointerId.current = event.pointerId;
      pointerOrigin.current = { x: event.clientX, y: event.clientY };
      pointerStartTime.current = event.timeStamp;
      panActive.current = false;

      const measuredWidth =
        width ?? event.currentTarget.getBoundingClientRect().width;
      panAllowed.current =
        !reduceMotion &&
        (allowWideGesture ||
          measuredWidth <= LIQUID_GLASS_BUTTON_MOTION.wideButtonThreshold);

      event.currentTarget.setPointerCapture(event.pointerId);
      beginInteraction();
      beginPressOpacity();
    },
    [
      allowWideGesture,
      beginInteraction,
      beginPressOpacity,
      disabled,
      reduceMotion,
      resetClickSuppression,
      width,
    ],
  );

  const handlePointerMove = useCallback<PointerEventHandler<HTMLElement>>(
    (event) => {
      if (
        event.pointerId !== activePointerId.current ||
        !panAllowed.current
      ) {
        return;
      }

      const dragX = event.clientX - pointerOrigin.current.x;
      const dragY = event.clientY - pointerOrigin.current.y;

      if (
        !panActive.current &&
        (Math.abs(dragX) > LIQUID_GLASS_BUTTON_MOTION.panActivationOffset ||
          Math.abs(dragY) > LIQUID_GLASS_BUTTON_MOTION.panActivationOffset)
      ) {
        panActive.current = true;
        endInteraction();
      }

      if (!panActive.current) {
        return;
      }

      const factorX = rubberBandFactor(dragX);
      const factorY = rubberBandFactor(dragY);

      interaction.scaleX.stop();
      interaction.scaleY.stop();
      interaction.translateX.stop();
      interaction.translateY.stop();
      interaction.scaleX.set(
        1 +
          LIQUID_GLASS_BUTTON_MOTION.axisStretch * factorX -
          LIQUID_GLASS_BUTTON_MOTION.axisStretch * factorY,
      );
      interaction.scaleY.set(
        1 +
          LIQUID_GLASS_BUTTON_MOTION.axisStretch * factorY -
          LIQUID_GLASS_BUTTON_MOTION.axisStretch * factorX,
      );
      interaction.translateX.set(rubberBandTranslation(dragX));
      interaction.translateY.set(rubberBandTranslation(dragY));
    },
    [endInteraction, interaction],
  );

  const handlePointerUp = useCallback<PointerEventHandler<HTMLElement>>(
    (event) => {
      if (event.pointerId !== activePointerId.current) {
        return;
      }

      const exceededTapDuration =
        event.timeStamp - pointerStartTime.current >
        LIQUID_GLASS_BUTTON_MOTION.tapMaxDuration;
      finishPointerInteraction(exceededTapDuration);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    },
    [finishPointerInteraction],
  );

  const handlePointerCancel = useCallback<
    PointerEventHandler<HTMLElement>
  >(
    (event) => {
      if (event.pointerId !== activePointerId.current) {
        return;
      }

      finishPointerInteraction(true);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    },
    [finishPointerInteraction],
  );

  const handleLostPointerCapture = useCallback<
    PointerEventHandler<HTMLElement>
  >(
    (event) => {
      if (event.pointerId === activePointerId.current) {
        finishPointerInteraction(true);
      }
    },
    [finishPointerInteraction],
  );

  const handleKeyDown = useCallback<KeyboardEventHandler<HTMLElement>>(
    (event) => {
      const key = normalizedActivationKey(event.key);
      if (key === null || disabled) {
        return;
      }

      if (!nativeActivation) {
        event.preventDefault();
      }
      if (event.repeat || activeKeyboardKey.current !== null) {
        return;
      }

      activeKeyboardKey.current = key;
      beginInteraction();
      beginPressOpacity();
    },
    [beginInteraction, beginPressOpacity, disabled, nativeActivation],
  );

  const handleKeyUp = useCallback<KeyboardEventHandler<HTMLElement>>(
    (event) => {
      const key = normalizedActivationKey(event.key);
      if (key === null) {
        return;
      }

      if (!nativeActivation) {
        event.preventDefault();
      }
      if (activeKeyboardKey.current !== key) {
        return;
      }

      activeKeyboardKey.current = null;
      endInteraction();
      endPressOpacity();

      if (!disabled && !nativeActivation) {
        suppressImmediateClick();
        onActivate();
      }
    },
    [
      disabled,
      endInteraction,
      endPressOpacity,
      nativeActivation,
      onActivate,
      suppressImmediateClick,
    ],
  );

  const handleBlur = useCallback<FocusEventHandler<HTMLElement>>(() => {
    if (activeKeyboardKey.current === null) {
      return;
    }

    activeKeyboardKey.current = null;
    endInteraction();
    endPressOpacity();
  }, [endInteraction, endPressOpacity]);

  const handleClick = useCallback<MouseEventHandler<HTMLElement>>(
    (event) => {
      if (disabled || suppressClick.current) {
        event.preventDefault();
        resetClickSuppression();
        return;
      }

      if (nativeActivation) {
        return;
      }

      event.preventDefault();
      onActivate();
    },
    [disabled, nativeActivation, onActivate, resetClickSuppression],
  );

  useEffect(() => {
    if (!disabled) {
      return;
    }

    activeKeyboardKey.current = null;
    activePointerId.current = null;
    panActive.current = false;
    panAllowed.current = false;
    resetClickSuppression();
    endInteraction();
    endPressOpacity();
    resetPan();
  }, [
    disabled,
    endInteraction,
    endPressOpacity,
    resetClickSuppression,
    resetPan,
  ]);

  useEffect(
    () => () => {
      clearZIndexReset();
      resetClickSuppression();
      interaction.scale.stop();
      interaction.scaleX.stop();
      interaction.scaleY.stop();
      interaction.translateX.stop();
      interaction.translateY.stop();
      interaction.highlightOpacity.stop();
      interaction.zIndex.stop();
    }, [clearZIndexReset, interaction, resetClickSuppression],
  );

  const visualStyle = useMemo<MotionStyle>(
    () => ({
      transform,
      transformOrigin: "center",
      zIndex: interaction.zIndex,
    }),
    [interaction.zIndex, transform],
  );

  const highlightStyle = useMemo<MotionStyle>(
    () => ({ opacity: interaction.highlightOpacity }),
    [interaction.highlightOpacity],
  );

  return {
    buttonProps: {
      onBlur: handleBlur,
      onClick: handleClick,
      onKeyDown: handleKeyDown,
      onKeyUp: handleKeyUp,
      onLostPointerCapture: handleLostPointerCapture,
      onPointerCancel: handlePointerCancel,
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
    },
    handleBlur,
    handleClick,
    handleKeyDown,
    handleKeyUp,
    handleLostPointerCapture,
    handlePointerCancel,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    highlightStyle,
    interaction,
    visualStyle,
  };
}
