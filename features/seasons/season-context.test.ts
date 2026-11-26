import { describe, expect, it } from "vitest";

import { seasonDates } from "@/components/data-table/data-table";

import { seasonSlug } from "./season-context";

describe("seasonSlug", () => {
  it("turns a season's name into its link form", () => {
    expect(seasonSlug({ name: "Summer 2082" })).toBe("summer-2082");
    expect(seasonSlug({ name: "  Winter 2081 (long) " })).toBe("winter-2081-long");
  });
});

describe("seasonDates", () => {
  const season = { from: "2026-01-01", to: "2026-03-31" };

  it("keeps a list to the season when no dates are picked", () => {
    expect(seasonDates("date", {}, season)).toEqual({ dateFrom: "2026-01-01", dateTo: "2026-03-31" });
  });

  it("keeps the user's own dates inside the season", () => {
    expect(seasonDates("date", { dateFrom: "2026-02-01", dateTo: "2026-02-10" }, season)).toEqual({
      dateFrom: "2026-02-01",
      dateTo: "2026-02-10",
    });
  });

  it("never lets picked dates reach outside the season", () => {
    expect(seasonDates("date", { dateFrom: "2025-06-01", dateTo: "2026-12-31" }, season)).toEqual({
      dateFrom: "2026-01-01",
      dateTo: "2026-03-31",
    });
  });
});
