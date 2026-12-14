import {
  formatDay,
  fromCalendarText,
  inBsRange,
  isProvisional,
  monthLabel,
  monthOf,
  toCalendarIso,
  yearOf,
  type Calendar,
  type Period,
} from "./calendar";

// How dates are shown and typed for the signed-in user: AD or BS (their choice, in the account
// page). The API always speaks AD (YYYY-MM-DD); only this layer turns it into the user's calendar.
//
// ponytail: a module-level setting, not a React context. AuthGuard sets it from the signed-in user
// before rendering the app and remounts the app when it changes, so every formatDate call (70+,
// many outside components) reads the right calendar without threading a hook through all of them.

const FACTORY_TIME_ZONE = "Asia/Kathmandu";

let current: Calendar = "AD";

/** Called by AuthGuard with the signed-in user's choice. */
export function setDisplayCalendar(calendar: Calendar): void {
  current = calendar;
}

/** The calendar dates are shown in right now. */
export function displayCalendar(): Calendar {
  return current;
}

const factoryDate = new Intl.DateTimeFormat("en-CA", { timeZone: FACTORY_TIME_ZONE });
const factoryTime = new Intl.DateTimeFormat("en-US", {
  timeZone: FACTORY_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});
const factoryTimeSeconds = new Intl.DateTimeFormat("en-US", {
  timeZone: FACTORY_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});

/** Today (YYYY-MM-DD, AD) at the factory, as the API counts it, whatever the device's timezone. */
export function todayISO(now: Date = new Date()): string {
  return factoryDate.format(now);
}

/** The factory day (YYYY-MM-DD, AD) a timestamp falls on. */
export function factoryDay(at: string | Date): string {
  return todayISO(typeof at === "string" ? new Date(at) : at);
}

/** A business date (YYYY-MM-DD, AD) in the user's calendar: "7 Dec 2026" or "21 Mangsir 2083". */
export function formatDate(value: string): string {
  return formatDay(value, current);
}

/** Without the year: "7 Dec" or "21 Mangsir" (charts, compact lists). */
export function formatShortDate(value: string): string {
  return formatDay(value, current, { year: false });
}

/** A timestamp as its factory day and time: "21 Mangsir 2083, 3:05 PM". */
export function formatDateTime(at: string | Date, { seconds = false } = {}): string {
  const date = typeof at === "string" ? new Date(at) : at;

  if (Number.isNaN(date.getTime())) return String(at);

  return `${formatDate(todayISO(date))}, ${(seconds ? factoryTimeSeconds : factoryTime).format(date)}`;
}

/** A timestamp's time of day at the factory: "3:05 PM". */
export function formatTime(at: string | Date): string {
  return factoryTime.format(typeof at === "string" ? new Date(at) : at);
}

/** A month key (YYYY-MM, in `calendar`'s numbering) as "Mangsir 2083" / "Dec 2026". */
export function formatMonth(key: string, calendar: Calendar = current, options?: { year?: boolean }): string {
  return monthLabel(key, calendar, options);
}

/** The month (in the user's calendar) a date falls in, as AD dates. */
export function monthAt(date: string = todayISO()): Period {
  return monthOf(date, current);
}

/** The year (BS: Baisakh–Chaitra) a date falls in, as AD dates. */
export function yearAt(date: string = todayISO()): Period {
  return yearOf(date, current);
}

/** The YYYY-MM-DD the user reads and types (BS numbering for BS users). */
export function toInputText(value: string): string {
  return value ? toCalendarIso(value, current) : "";
}

/** A date typed in the user's calendar → AD YYYY-MM-DD, or null when it is not a real date. */
export function fromInputText(text: string): string | null {
  return fromCalendarText(text, current);
}

/** The year a date belongs to in the user's calendar ("2083" for 7 Dec 2026 in BS). */
export function yearKey(value: string): string {
  return yearOf(value, current === "BS" && inBsRange(value) ? "BS" : "AD").key;
}

/** BS dates after the last published calendar year can still change (see BS_CONFIRMED_THROUGH). */
export function isProvisionalDate(value: string): boolean {
  return current === "BS" && isProvisional(value);
}

export type { Calendar };

/** "just now", "5 min ago", "3 h ago", "2 d ago", then the date. */
export function relativeTime(at: string): string {
  const seconds = Math.round((Date.now() - new Date(at).getTime()) / 1000);

  if (seconds < 45) return "just now";

  const minutes = Math.round(seconds / 60);

  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.round(minutes / 60);

  if (hours < 24) return `${hours} h ago`;

  const days = Math.round(hours / 24);

  return days < 7 ? `${days} d ago` : formatDate(factoryDay(at));
}
