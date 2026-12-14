import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Permission } from "@/features/auth/types/auth.types";
import { api } from "@/lib/api-client";
import { renderWithClient } from "@/test/render";

import { DispatchPage } from "./dispatch-page";
import type { Dispatch } from "./godown.api";

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "d1" }), useRouter: () => ({ replace: vi.fn() }) }));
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

const base: Dispatch = {
  id: "d1",
  number: 7,
  revision: 0,
  replacesId: null,
  replacedById: null,
  createdById: "store",
  status: "POSTED",
  date: "2026-12-10",
  party: "Gupta Stores",
  challan: "CH-9",
  notes: null,
  pieces: 15,
  lines: [{ article: { id: "a1", code: "ITM-1", name: "Football Set" }, sizeLabel: "XL", quantity: 15 }],
  createdBy: "Store",
  createdAt: "2026-12-10T05:00:00Z",
  reversal: null,
};

function serve(dispatch: Dispatch) {
  vi.spyOn(api, "get").mockImplementation((url: string) =>
    Promise.resolve({ data: { success: true, data: url.startsWith("/history") ? { events: [] } : { dispatch } } }),
  );
}

describe("DispatchPage", () => {
  beforeEach(() => {
    user = { id: "owner", permissions: ["godown.view", "godown.manage"] };
  });

  it("shows the pieces sent and offers Edit to people who may correct it", async () => {
    serve(base);
    renderWithClient(<DispatchPage />);

    expect(await screen.findByRole("heading", { name: "Dispatch DS-0007" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Football Set/ })).toHaveAttribute("href", "/godown/a1");
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("lets only the person who entered it fix it with Fix own entries", async () => {
    serve(base);
    user = { id: "someone", permissions: ["godown.view", "corrections.self"] };
    renderWithClient(<DispatchPage />);

    await screen.findByRole("heading", { name: "Dispatch DS-0007" });
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("explains a deleted dispatch and offers no Edit", async () => {
    serve({ ...base, status: "REVERSED", reversal: { at: "2026-12-12T05:00:00Z", by: "Olivia", reason: null } });
    renderWithClient(<DispatchPage />);

    expect(await screen.findByText("This dispatch was deleted")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("points an older version to the current one", async () => {
    serve({ ...base, status: "REVERSED", replacedById: "d2", reversal: { at: "2026-12-12T05:00:00Z", by: "Olivia", reason: null } });
    renderWithClient(<DispatchPage />);

    expect(await screen.findByRole("link", { name: "Open current version" })).toHaveAttribute("href", "/godown/dispatches/d2");
  });
});
