import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

import { orderRowActions, RowMenuItems, type RowAction } from "./row-menu";

const items: RowAction[] = [
  { group: "delete", label: "Delete purchase", onSelect: vi.fn() },
  { group: "workflow", label: "Add bill", onSelect: vi.fn() },
  { group: "edit", label: "Edit purchase", onSelect: vi.fn() },
  { group: "goto", label: "Open fabric", href: "/fabric/1" },
  { group: "open", label: "Open purchase", href: "/fabric/purchases/1" },
  { group: "workflow", label: "Hidden one", onSelect: vi.fn(), hidden: true },
];

describe("row menu", () => {
  it("puts actions in the fixed order whatever order they come in, without hidden ones", () => {
    expect(orderRowActions(items).map((group) => group.map((item) => item.label))).toEqual([
      ["Open purchase", "Open fabric", "Add bill"],
      ["Edit purchase", "Delete purchase"],
    ]);
  });

  it("shows Delete last, in red", () => {
    render(
      <DropdownMenu open>
        <DropdownMenuTrigger>⋯</DropdownMenuTrigger>
        <DropdownMenuContent>
          <RowMenuItems items={items} />
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    const labels = screen.getAllByRole("menuitem").map((item) => item.textContent);

    expect(labels).toEqual(["Open purchase", "Open fabric", "Add bill", "Edit purchase", "Delete purchase"]);
    expect(screen.getByRole("menuitem", { name: "Delete purchase" })).toHaveAttribute("data-variant", "destructive");
  });
});
