import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { api, ApiError } from "@/lib/api-client";
import { renderWithClient } from "@/test/render";

import type { Impact } from "./corrections.api";
import { BlockedDialog } from "./blocked-dialog";
import { DeleteDialog } from "./delete-dialog";
import { UndoChainDialog } from "./undo-chain-dialog";

const record = {
  kind: "inward",
  id: "p1",
  number: "P-12",
  label: "Purchase P-12",
  href: "/fabric/purchases/p1",
  postedAt: "2026-12-12T05:00:00Z",
};
const cutting = {
  kind: "cuttingBatch",
  id: "c1",
  number: "CUT-4",
  label: "Cutting CUT-4 · L-2",
  href: "/cutting/c1",
  postedAt: "2026-12-13T05:00:00Z",
};

function impact(patch: Partial<Impact> = {}): Impact {
  return {
    record,
    deletable: true,
    effects: ["Patta cloth stock 170 → 70 kg"],
    blockers: [],
    hardBlockers: [],
    chain: [],
    chainEffects: ["Patta cloth stock 170 → 70 kg"],
    chainToken: "a".repeat(64),
    canUndoChain: true,
    seasonCorrection: null,
    ...patch,
  };
}

function serve(data: Impact) {
  vi.spyOn(api, "get").mockResolvedValue({ data: { success: true, data } });
}

describe("DeleteDialog", () => {
  it("shows what will change and deletes with an optional reason", async () => {
    serve(impact());
    const onDelete = vi.fn().mockResolvedValue(undefined);

    renderWithClient(
      <DeleteDialog
        kind="inward"
        id="p1"
        title="Delete purchase P-12?"
        confirmLabel="Delete purchase"
        onDelete={onDelete}
        onOpenChange={vi.fn()}
      />,
    );

    expect(await screen.findByText("Patta cloth stock 170 → 70 kg")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete purchase" }));

    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(null, {}));
  });

  it("corrects a closed season's record in the current season, with a reason", async () => {
    serve(impact({ canUndoChain: false, seasonCorrection: { season: "Winter 2082", openSeason: "Summer 2083", allowed: true } }));
    const onDelete = vi.fn().mockResolvedValue(undefined);

    renderWithClient(
      <DeleteDialog
        kind="inward"
        id="p1"
        title="Delete purchase P-12?"
        confirmLabel="Delete purchase"
        onDelete={onDelete}
        onOpenChange={vi.fn()}
      />,
    );

    expect(await screen.findByText(/P-12 belongs to the ended season Winter 2082/)).toBeInTheDocument();
    expect(screen.getByText("Summer 2083")).toBeInTheDocument();

    const confirm = screen.getByRole("button", { name: "Correct in current season" });

    // The reason is what a later reader of the closed season gets: required.
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Bale never delivered" } });
    fireEvent.click(confirm);

    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("Bale never delivered", { currentSeason: true }));
  });

  it("asks for a season to be started when none is open", async () => {
    serve(impact({ canUndoChain: false, seasonCorrection: { season: "Winter 2082", openSeason: null, allowed: true } }));

    renderWithClient(
      <DeleteDialog
        kind="inward"
        id="p1"
        title="Delete purchase P-12?"
        confirmLabel="Delete purchase"
        onDelete={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    );

    expect(await screen.findByRole("link", { name: "Start a season" })).toHaveAttribute("href", "/seasons");
    expect(screen.queryByRole("button", { name: "Correct in current season" })).not.toBeInTheDocument();
  });

  it("lists what blocks it and offers Undo everything", async () => {
    serve(impact({ deletable: false, blockers: [cutting], chain: [cutting] }));

    renderWithClient(
      <DeleteDialog
        kind="inward"
        id="p1"
        title="Delete purchase P-12?"
        confirmLabel="Delete purchase"
        onDelete={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    );

    expect(await screen.findByRole("link", { name: /CUT-4/ })).toHaveAttribute("href", "/cutting/c1");
    expect(screen.queryByRole("button", { name: "Delete purchase" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Undo everything/ })).toBeInTheDocument();
  });

  it("explains entries that can never be undone, without Undo everything", async () => {
    serve(
      impact({
        deletable: false,
        blockers: [cutting],
        chain: [cutting],
        hardBlockers: [{ ...cutting, reason: "Lot L-2 is completed. Reopen it first." }],
      }),
    );

    renderWithClient(
      <DeleteDialog
        kind="inward"
        id="p1"
        title="Delete purchase P-12?"
        confirmLabel="Delete purchase"
        onDelete={vi.fn()}
        onOpenChange={vi.fn()}
      />,
    );

    expect(await screen.findByText("Lot L-2 is completed. Reopen it first.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Undo everything/ })).not.toBeInTheDocument();
  });
});

describe("UndoChainDialog", () => {
  it("lists every entry and only undoes after the number is typed", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { success: true, data: { count: 2 } } });
    const onDone = vi.fn();

    renderWithClient(
      <UndoChainDialog
        kind="inward"
        id="p1"
        impact={impact({
          deletable: false,
          blockers: [cutting],
          chain: [cutting],
        })}
        onOpenChange={vi.fn()}
        onDone={onDone}
      />,
    );

    expect(screen.getByRole("link", { name: /CUT-4/ })).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Undo everything" });
    expect(confirm).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Type P-12 to confirm/), {
      target: { value: "P-1" },
    });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Type P-12 to confirm/), {
      target: { value: "P-12" },
    });
    expect(confirm).toBeEnabled();

    fireEvent.click(confirm);

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/corrections/inward/p1/undo-chain", {
        token: "a".repeat(64),
        reason: null,
      }),
    );
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(2));
  });
});

describe("BlockedDialog", () => {
  it("shows one link per blocking entry", () => {
    const error = new ApiError(409, "BLOCKED", "Cutting used this fabric.", undefined, [
      {
        kind: "cuttingBatch",
        id: "c1",
        label: "CUT-4 · L-2",
        href: "/cutting/c1",
      },
      {
        kind: "cuttingBatch",
        id: "c2",
        label: "CUT-5 · L-2",
        href: "/cutting/c2",
      },
    ]);

    renderWithClient(<BlockedDialog error={error} onClose={vi.fn()} />);

    expect(screen.getByText("Cutting used this fabric.")).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/cutting/c1",
      "/cutting/c2",
    ]);
  });
});
