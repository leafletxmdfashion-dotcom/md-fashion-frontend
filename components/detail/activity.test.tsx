import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { api } from "@/lib/api-client";
import { renderWithClient } from "@/test/render";

import { ActivityTimeline, describeChanges } from "./activity";

describe("describeChanges", () => {
  it("lists only the fields that changed, with readable names", () => {
    expect(
      describeChanges(
        { quantity: 100, supplier: "Ram", invoiceRef: "A1" },
        { quantity: 80, supplier: "Ram", invoiceRef: null },
      ),
    ).toEqual([
      { field: "Quantity", from: "100", to: "80" },
      { field: "Invoice ref", from: "A1", to: "—" },
    ]);
  });
});

describe("ActivityTimeline", () => {
  it("shows who did what, the changed values and the reason", async () => {
    vi.spyOn(api, "get").mockResolvedValue({
      data: {
        success: true,
        data: {
          events: [
            {
              id: "e1",
              at: new Date().toISOString(),
              type: "FABRIC_INWARD_EDITED",
              label: "Purchase edited",
              severity: "notice",
              actor: { name: "Sita", roleName: "Store Keeper" },
              reason: "Typo",
              metadata: { before: { quantity: 100 }, after: { quantity: 80 } },
            },
          ],
        },
      },
    });

    renderWithClient(<ActivityTimeline kind="inward" id="1" />);

    expect(await screen.findByText("Purchase edited")).toBeInTheDocument();
    expect(screen.getByText(/Sita/)).toBeInTheDocument();
    expect(screen.getByText("Quantity")).toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
    expect(screen.getByText("80")).toBeInTheDocument();
    expect(screen.getByText(/Typo/)).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/history/inward/1", expect.anything());
  });

  it("says so when nothing is recorded yet", async () => {
    vi.spyOn(api, "get").mockResolvedValue({
      data: { success: true, data: { events: [] } },
    });

    renderWithClient(<ActivityTimeline kind="inward" id="1" />);

    expect(await screen.findByText("No activity recorded yet.")).toBeInTheDocument();
  });
});
