"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { toast } from "sonner";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatDay } from "@/lib/calendar";
import { todayISO } from "@/lib/dates";

import { useUpdateProfile } from "../hooks/use-account";
import { useCurrentUser } from "../hooks/use-current-user";
import type { CurrentUser } from "../types/auth.types";

type Calendar = CurrentUser["calendar"];

/** Saves the signed-in user's calendar; the app redraws in it. Shared by every calendar switch. */
export function useChooseCalendar() {
  const { data: user } = useCurrentUser();
  const update = useUpdateProfile();

  const choose = (calendar: Calendar) => {
    if (!user || calendar === user.calendar || update.isPending) return;

    update.mutate(
      { calendar },
      {
        onSuccess: () => toast.success(calendar === "BS" ? "Dates are now in Nepali (BS)." : "Dates are now in English (AD)."),
        onError: () => toast.error("Could not change the calendar. Try again."),
      },
    );
  };

  return { calendar: user?.calendar, choose };
}

const FULL = [
  { value: "BS", label: "Nepali (BS)" },
  { value: "AD", label: "English (AD)" },
] as const;

/** The full switch with today in both calendars (Account and Settings). */
export function CalendarChoice() {
  const { calendar, choose } = useChooseCalendar();
  const today = todayISO();

  if (!calendar) return null;

  return (
    <div className="grid max-w-sm gap-2">
      <SegmentedControl aria-label="Calendar" value={calendar} onValueChange={choose} options={FULL} fill />
      <p className="text-xs text-muted-foreground">
        Today is {formatDay(today, "BS")} ({formatDay(today, "AD")}). Records are kept the same either way; only how
        you see and type dates changes. Others choose their own.
      </p>
    </div>
  );
}

/**
 * The compact switch in the top bar, on every page. Same frame as the season button beside it
 * (outline, h-8, card background), so the bar reads as one row of controls.
 */
export function CalendarToggle() {
  const { calendar, choose } = useChooseCalendar();

  if (!calendar) return null;

  return (
    <RadioGroup
      value={calendar}
      onValueChange={(next) => choose(next as Calendar)}
      aria-label="Date calendar"
      title="Show dates in Nepali (BS) or English (AD)"
      className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-[min(var(--radius-md),10px)] border border-border bg-card p-0.5 shadow-xs pointer-coarse:h-10 dark:border-input dark:bg-input/30"
    >
      {(["BS", "AD"] as const).map((option) => (
        <Radio.Root
          key={option}
          value={option}
          className="inline-flex h-full min-w-9 cursor-pointer items-center justify-center rounded-[min(calc(var(--radius-md)-2px),8px)] px-2 text-xs font-medium text-muted-foreground transition-colors outline-none select-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:bg-muted data-checked:font-semibold data-checked:text-foreground"
        >
          {option}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
