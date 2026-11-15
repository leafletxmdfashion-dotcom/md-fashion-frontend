"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export interface SegmentOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: LucideIcon;
  disabled?: boolean;
}

/** Same timing as the tab bar's indicator (components/ui/tabs.tsx), so every switcher moves alike. */
const slide = "duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

/** Box of one option; shared by the real options and their copy inside the indicator so both line up. */
const itemClassName =
  "inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap sm:h-8 sm:px-3.5 sm:text-[13px] [&_svg]:size-3.5 [&_svg]:shrink-0";

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
  /** The group's padding-box width, so the label copy lays out exactly like the real options. */
  inner: number;
}

/**
 * One-of-few choice (period, view, unit): a radio group that looks and moves like the tab bar —
 * muted tray, and a filled indicator that slides to the chosen option. Like the tabs, the
 * indicator is a window over a copy of every label in the active colour, so text changes colour
 * exactly where the fill is. Arrow keys move between options; scrolls sideways when narrow.
 * `size="inline"` fits inside an InputGroup addon (unit switchers) and does not slide.
 */
export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  size = "default",
  fill = false,
  invalid,
  className,
  ...props
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentOption<T>[];
  size?: "default" | "inline";
  /** Stretch options to equal widths across the full row. */
  fill?: boolean;
  invalid?: boolean;
  className?: string;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}) {
  const sliding = size === "default";
  const rootRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  // The first position is placed, not animated; moves after that slide.
  const [ready, setReady] = useState(false);
  const layout = fill ? "grid auto-cols-fr grid-flow-col" : "flex";

  useLayoutEffect(() => {
    const root = rootRef.current;

    if (!sliding || !root) return;

    const measure = () => {
      const checked = root.querySelector<HTMLElement>("[data-segment][data-checked]");

      setBox(
        checked
          ? {
              left: checked.offsetLeft,
              top: checked.offsetTop,
              width: checked.offsetWidth,
              height: checked.offsetHeight,
              inner: root.clientWidth,
            }
          : null,
      );
    };

    measure();

    const frame = requestAnimationFrame(() => setReady(true));
    const observer = new ResizeObserver(measure);

    observer.observe(root);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [sliding, value, options]);

  return (
    <RadioGroup
      ref={rootRef}
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      aria-invalid={invalid ? true : undefined}
      className={cn(
        sliding
          ? cn(
              "relative isolate max-w-full min-w-0 gap-0.5 overflow-x-auto overflow-y-hidden rounded-lg border bg-muted p-0.5 [scrollbar-width:none] sm:p-1 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 [&::-webkit-scrollbar]:hidden",
              fill ? layout : "flex w-fit",
            )
          : // Part of the field: a thin divider, no tray, so the unit reads as the input's suffix.
            "inline-flex h-6 w-fit items-center gap-0.5 border-l border-input pl-1.5",
        className,
      )}
      {...props}
    >
      {options.map(({ value: option, label, icon: Icon, disabled }) => (
        <Radio.Root
          key={option}
          value={option}
          disabled={disabled}
          data-segment=""
          className={cn(
            "cursor-pointer text-muted-foreground transition-colors duration-200 outline-none select-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-disabled:cursor-not-allowed data-disabled:opacity-40",
            sliding
              ? itemClassName
              : "inline-flex h-6 min-w-8 items-center justify-center rounded-md px-2 text-xs font-medium whitespace-nowrap data-checked:bg-muted data-checked:font-semibold data-checked:text-foreground pointer-coarse:h-8 pointer-coarse:min-w-10",
          )}
        >
          {Icon ? <Icon className="size-3.5 shrink-0" aria-hidden /> : null}
          {label}
        </Radio.Root>
      ))}

      {sliding && box ? (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-0 left-0 z-10 overflow-hidden rounded-md bg-primary shadow-sm dark:bg-foreground",
            ready && cn("transition-[translate,width,height]", slide),
          )}
          style={{ width: box.width, height: box.height, translate: `${box.left}px ${box.top}px` }}
        >
          <span
            className={cn(
              "absolute top-0 left-0 gap-0.5 p-0.5 text-primary-foreground sm:p-1 dark:text-background",
              layout,
              ready && cn("transition-[translate]", slide),
            )}
            style={{ width: box.inner, translate: `${-box.left}px ${-box.top}px` }}
          >
            {options.map(({ value: option, label, icon: Icon }) => (
              <span key={option} className={itemClassName}>
                {Icon ? <Icon className="size-3.5 shrink-0" aria-hidden /> : null}
                {label}
              </span>
            ))}
          </span>
        </span>
      ) : null}
    </RadioGroup>
  );
}
