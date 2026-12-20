import type { CSSProperties, SVGProps } from "react";

export type ActionIconName = "arrow-up-right" | "plus" | "shield-check";

export type ActionIconProps = Omit<
  SVGProps<SVGSVGElement>,
  "children" | "color" | "height" | "width"
> & {
  name: ActionIconName;
  size?: number;
  color?: string;
  style?: CSSProperties;
};

export function ActionIcon({
  name,
  size = 22,
  color = "currentColor",
  style,
  ...svgProps
}: ActionIconProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke={color}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ display: "block", flex: "none", ...style }}
      {...svgProps}
    >
      {name === "arrow-up-right" ? (
        <>
          <path d="M7 17 17 7" />
          <path d="M8 7h9v9" />
        </>
      ) : name === "plus" ? (
        <>
          <path d="M5 12h14" />
          <path d="M12 5v14" />
        </>
      ) : (
        <>
          <path d="M12 3 5.5 5.7v5.7c0 4.2 2.7 7.7 6.5 9.6 3.8-1.9 6.5-5.4 6.5-9.6V5.7L12 3Z" />
          <path d="m9 12 2 2 4-4" />
        </>
      )}
    </svg>
  );
}

export default ActionIcon;
