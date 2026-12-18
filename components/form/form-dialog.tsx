"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const WIDTH = { md: "sm:max-w-xl", lg: "sm:max-w-2xl", xl: "sm:max-w-3xl", "2xl": "sm:max-w-4xl" } as const;

/**
 * The shape every entry form shares: a title that stays put, sections that scroll, and a footer
 * that stays put with the running total on the left and the buttons on the right. On a phone it
 * takes nearly the whole screen and the buttons stack, primary on top.
 */
export function FormDialog({
  title,
  description,
  size = "lg",
  onOpenChange,
  onSubmit,
  initialFocus,
  summary,
  actions,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  size?: keyof typeof WIDTH;
  onOpenChange: (open: boolean) => void;
  onSubmit: () => void;
  /** Where typing starts, when not at the first field. */
  initialFocus?: React.ComponentProps<typeof DialogContent>["initialFocus"];
  /** Shown beside the buttons, e.g. "30 pcs to issue". Announced as it changes. */
  summary?: React.ReactNode;
  /** Cancel first, then the one primary button. */
  actions: React.ReactNode;
  /** `FormSection`s (and a `FormAlert` on top when saving failed). */
  children: React.ReactNode;
}) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        initialFocus={initialFocus}
        className={cn(
          "flex max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-h-[calc(100dvh-3rem)]",
          WIDTH[size],
        )}
      >
        <DialogHeader className="gap-1.5 border-b px-4 py-4 pr-12 sm:px-6">
          <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
          {description ? <DialogDescription className="text-[13px]">{description}</DialogDescription> : null}
        </DialogHeader>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <div className="grid min-h-0 flex-1 content-start divide-y overflow-y-auto overscroll-contain *:px-4 *:py-5 sm:*:px-6">
            {children}
          </div>
          <div className="flex flex-col gap-3 border-t bg-surface-subtle px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="min-h-5 text-[13px] text-muted-foreground" aria-live="polite">
              {summary}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">{actions}</div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One step of a form: a number, what it is, a line of help, and its fields. */
export function FormSection({
  step,
  title,
  optional,
  hint,
  aside,
  children,
}: {
  step?: number;
  title: string;
  optional?: boolean;
  hint?: React.ReactNode;
  /** A control for the whole section, e.g. "Issue all waiting". */
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="grid content-start gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-start gap-2.5">
          {step ? (
            <span
              aria-hidden
              className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground tabular-nums"
            >
              {step}
            </span>
          ) : null}
          <div className="min-w-0">
            <h3 className="text-sm leading-5 font-semibold">
              {title}
              {optional ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}
            </h3>
            {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
