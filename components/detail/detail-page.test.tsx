import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-client";

import { DetailPage, DetailState } from "./detail-page";

// The real frame needs the sidebar and season banner; a plain stand-in keeps the test on the layout.
vi.mock("@/components/page-header", () => ({
  Page: ({ title, description, actions, children }: Record<string, ReactNode>) => (
    <div>
      <h1>{title}</h1>
      <div>{description}</div>
      <div>{actions}</div>
      {children}
    </div>
  ),
}));

const back = { href: "/fabric/purchases", label: "Back to purchases" };

describe("DetailPage", () => {
  it("shows the title, status, figures, content and side panels", () => {
    render(
      <DetailPage
        title="Purchase #12"
        status={<span>Posted</span>}
        subtitle="Patta cloth · 12 Dec 2026"
        back={back}
        actions={<button type="button">Edit</button>}
        metrics={[{ label: "Quantity", value: "100", unit: "kg" }, false]}
        aside={<p>Details here</p>}
      >
        <p>Main content</p>
      </DetailPage>,
    );

    expect(screen.getByRole("heading", { name: "Purchase #12" })).toBeInTheDocument();
    expect(screen.getByText("Posted")).toBeInTheDocument();
    expect(screen.getByText("Patta cloth · 12 Dec 2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByText("Quantity")).toBeInTheDocument();
    expect(screen.getByText("Main content")).toBeInTheDocument();
    expect(screen.getByText("Details here")).toBeInTheDocument();
  });
});

describe("DetailState", () => {
  it("explains a missing record and links back", () => {
    render(
      <DetailState
        title="Purchase"
        back={back}
        isPending={false}
        error={new ApiError(404, "NOT_FOUND", "Purchase not found.")}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByText("This record doesn't exist or was removed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to purchases" })).toHaveAttribute("href", "/fabric/purchases");
  });

  it("renders nothing once the record has loaded", () => {
    const { container } = render(
      <DetailState title="Purchase" back={back} isPending={false} error={null} onRetry={vi.fn()} />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
