import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DateField } from "@/components/ui/date-field";

import {
  factoryDay,
  formatDate,
  formatDateTime,
  formatShortDate,
  fromInputText,
  monthAt,
  setDisplayCalendar,
  toInputText,
  yearAt,
  yearKey,
} from "./dates";

afterEach(() => setDisplayCalendar("AD"));

describe("dates in the user's calendar", () => {
  it("shows the same stored date in AD or BS", () => {
    expect(formatDate("2026-12-07")).toBe("7 Dec 2026");
    expect(formatShortDate("2026-12-07")).toBe("7 Dec");

    setDisplayCalendar("BS");

    expect(formatDate("2026-12-07")).toBe("21 Mangsir 2083");
    expect(formatShortDate("2026-12-07")).toBe("21 Mangsir");
  });

  it("puts a timestamp on its factory day, not the UTC day", () => {
    // 18:30 UTC on 6 Dec is 00:15 on 7 Dec in Kathmandu.
    expect(factoryDay("2026-12-06T18:30:00.000Z")).toBe("2026-12-07");
    expect(formatDateTime("2026-12-06T18:30:00.000Z")).toBe("7 Dec 2026, 12:15 AM");

    setDisplayCalendar("BS");

    expect(formatDateTime("2026-12-06T18:30:00.000Z")).toBe("21 Mangsir 2083, 12:15 AM");
    expect(formatDateTime("not a time")).toBe("not a time");
  });

  it("reads and writes typed dates in the user's calendar", () => {
    expect(toInputText("2026-12-07")).toBe("2026-12-07");
    expect(fromInputText("2026-12-07")).toBe("2026-12-07");

    setDisplayCalendar("BS");

    expect(toInputText("2026-12-07")).toBe("2083-08-21");
    expect(toInputText("")).toBe("");
    expect(fromInputText("2083-08-21")).toBe("2026-12-07");
    expect(fromInputText("2083-08-30")).toBeNull();
  });

  it("gives months and years in the user's calendar", () => {
    expect(monthAt("2026-12-07")).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(yearAt("2026-12-07")).toMatchObject({ from: "2026-01-01" });
    expect(yearKey("2026-12-07")).toBe("2026");

    setDisplayCalendar("BS");

    expect(monthAt("2026-12-07")).toMatchObject({ key: "2083-08", from: "2026-11-17", to: "2026-12-15" });
    expect(yearAt("2026-12-07")).toMatchObject({ from: "2026-04-14", to: "2027-04-13" });
    expect(yearKey("2026-12-07")).toBe("2083");
    // Outside the BS calendar: grouped by AD year instead of failing.
    expect(yearKey("1900-05-01")).toBe("1900");
  });
});

function Harness({ initial = "", onValue }: { initial?: string; onValue: (value: string) => void }) {
  const [value, setValue] = useState(initial);

  return (
    <>
      <label htmlFor="d">Date</label>
      <DateField
        id="d"
        value={value}
        max="2026-12-07"
        onChange={(next) => {
          setValue(next);
          onValue(next);
        }}
      />
    </>
  );
}

describe("DateField", () => {
  it("is the browser's date input for AD users", () => {
    render(<Harness onValue={vi.fn()} />);

    expect(screen.getByLabelText("Date")).toHaveAttribute("type", "date");
  });

  it("takes BS typing for BS users and hands back the AD date", async () => {
    setDisplayCalendar("BS");

    const onValue = vi.fn();

    render(<Harness onValue={onValue} />);

    const input = screen.getByLabelText("Date");

    expect(input).toHaveAttribute("type", "text");

    await userEvent.type(input, "2083-08-21");

    expect(onValue).toHaveBeenLastCalledWith("2026-12-07");
    expect(screen.queryByText(/Type the date/)).toBeNull();
  });

  it("refuses a day the BS month does not have, instead of rolling over", async () => {
    setDisplayCalendar("BS");

    const onValue = vi.fn();

    render(<Harness onValue={onValue} />);

    // Mangsir 2083 has 29 days.
    await userEvent.type(screen.getByLabelText("Date"), "2083-08-30");

    expect(onValue).toHaveBeenLastCalledWith("");
    expect(screen.getByText(/Type the date as YYYY-MM-DD in Bikram Sambat/)).toBeInTheDocument();
    expect(screen.getByLabelText("Date")).toHaveAttribute("aria-invalid", "true");
  });

  it("catches an AD year typed into a BS field instead of saving a date ~57 years off", async () => {
    setDisplayCalendar("BS");

    const onValue = vi.fn();

    render(<Harness onValue={onValue} />);
    await userEvent.type(screen.getByLabelText("Date"), "2026-12-07");

    expect(onValue).toHaveBeenLastCalledWith("");
    expect(onValue).not.toHaveBeenCalledWith(expect.stringMatching(/^19/));
    expect(screen.getByText(/2026 looks like an English \(AD\) year/)).toBeInTheDocument();
  });

  it("sends nothing for a part-typed date, and takes a short form when the field is left", async () => {
    setDisplayCalendar("BS");

    const onValue = vi.fn();

    render(<Harness onValue={onValue} />);

    const input = screen.getByLabelText("Date");

    // On the way to 2083-08-21, "2083-08-2" is never sent as the 2nd.
    await userEvent.type(input, "2083-08-2");

    expect(onValue).not.toHaveBeenCalledWith("2026-11-18");

    await userEvent.clear(input);
    await userEvent.type(input, "2083-8-5");

    expect(onValue).toHaveBeenLastCalledWith("");

    await userEvent.tab();

    expect(onValue).toHaveBeenLastCalledWith("2026-11-21");
    expect(input).toHaveValue("2083-08-05");
  });

  it("shows a stored AD value in BS and flags one past the latest allowed", () => {
    setDisplayCalendar("BS");

    render(<Harness initial="2026-12-08" onValue={vi.fn()} />);

    expect(screen.getByLabelText("Date")).toHaveValue("2083-08-22");
    expect(screen.getByText("Choose 21 Mangsir 2083 or earlier.")).toBeInTheDocument();
  });

  it("picks a day from the Nepali month", async () => {
    setDisplayCalendar("BS");

    const onValue = vi.fn();

    render(<Harness initial="2026-12-01" onValue={onValue} />);

    await userEvent.click(screen.getByRole("button", { name: "Choose a date from the Nepali calendar" }));
    await userEvent.click(await screen.findByRole("button", { name: "21 Mangsir 2083 (7 Dec 2026)" }));

    expect(onValue).toHaveBeenLastCalledWith("2026-12-07");
    expect(screen.getByLabelText("Date")).toHaveValue("2083-08-21");
    // After the latest allowed day: not offered.
    await userEvent.click(screen.getByRole("button", { name: "Choose a date from the Nepali calendar" }));
    expect(await screen.findByRole("button", { name: "22 Mangsir 2083 (8 Dec 2026)" })).toBeDisabled();
  });
});
