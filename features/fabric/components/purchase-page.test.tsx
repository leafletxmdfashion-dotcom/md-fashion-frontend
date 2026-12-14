import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Permission } from "@/features/auth/types/auth.types";
import { api } from "@/lib/api-client";
import { renderWithClient } from "@/test/render";

import type { Inward } from "../types/fabric.types";
import { PurchasePage } from "./purchase-page";

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "p2" }), useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/components/page-header", () => ({
  Page: ({ title, actions, description, children }: Record<string, React.ReactNode>) => (
    <div>
      <h1>{title}</h1>
      <div>{description}</div>
      <div>{actions}</div>
      {children}
    </div>
  ),
}));

let user: { id: string; permissions: Permission[] };
vi.mock("@/features/auth/hooks/use-current-user", () => ({ useCurrentUser: () => ({ data: user }) }));

const base: Inward = {
  id: "p2",
  number: 12,
  fabric: { id: "f1", code: "FAB-0001", name: "Jersey", unit: "KG" },
  inwardDate: "2026-12-10",
  quantity: 100,
  rate: 500,
  amount: 50_000,
  supplier: "Shah Textiles",
  invoiceRef: null,
  notes: null,
  billStatus: "BILLED",
  billed: null,
  createdBy: "Store",
  createdById: "store",
  createdAt: "2026-12-10T05:00:00Z",
  revision: 0,
  replacesId: null,
  replacedById: null,
  reversal: null,
  seasonId: null,
};

function serve(inward: Inward) {
  vi.spyOn(api, "get").mockImplementation((url: string) =>
    Promise.resolve({
      data: { success: true, data: url.startsWith("/history") ? { events: [] } : { inward } },
    }),
  );
}

describe("PurchasePage", () => {
  beforeEach(() => {
    user = { id: "owner", permissions: ["fabric.view", "fabric.reverse", "costing.view"] };
  });

  it("offers Edit to people who may correct it", async () => {
    serve(base);
    renderWithClient(<PurchasePage />);

    expect(await screen.findByRole("heading", { name: "Purchase FI-0012" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByText("Rate")).toBeInTheDocument();
  });

  it("lets the person who entered it fix it with Fix own entries, and no one else", async () => {
    serve(base);
    user = { id: "store", permissions: ["fabric.view", "corrections.self"] };
    const { unmount } = renderWithClient(<PurchasePage />);
    expect(await screen.findByRole("button", { name: "Edit" })).toBeInTheDocument();
    // No See prices & costs: no rate figure.
    expect(screen.queryByText("Rate")).not.toBeInTheDocument();
    unmount();

    user = { id: "someone", permissions: ["fabric.view", "corrections.self"] };
    renderWithClient(<PurchasePage />);
    await screen.findByRole("heading", { name: "Purchase FI-0012" });
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("explains a deleted purchase and offers no Edit", async () => {
    serve({ ...base, reversal: { at: "2026-12-12T05:00:00Z", by: "Olivia", reason: "Typed twice" } });
    renderWithClient(<PurchasePage />);

    expect(await screen.findByText("This purchase was deleted")).toBeInTheDocument();
    expect(screen.getByText(/Typed twice/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("points an older version to the current one", async () => {
    serve({ ...base, replacedById: "p3", reversal: { at: "2026-12-12T05:00:00Z", by: "Olivia", reason: null } });
    renderWithClient(<PurchasePage />);

    expect(await screen.findByText("This is an older version of the purchase")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open current version" })).toHaveAttribute("href", "/fabric/purchases/p3");
  });
});
