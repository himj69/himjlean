import {
  createElement,
  type HTMLAttributes,
  type ReactNode,
} from "react";

export type PageWrapperElement = "div" | "main" | "section";

export type PageWrapperProps = Omit<
  HTMLAttributes<HTMLElement>,
  "children"
> & {
  as?: PageWrapperElement;
  children?: ReactNode;
};

export default function PageWrapper({
  as = "div",
  className = "",
  children,
  ...htmlProps
}: PageWrapperProps) {
  return createElement(
    as,
    {
      ...htmlProps,
      className: `page-wrapper ${className}`.trim(),
    },
    children,
  );
}
