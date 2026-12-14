import { describe, expect, it, vi } from "vitest";

import { openRow } from "./row-link";

const click = (patch: Partial<MouseEvent> = {}) => ({ ctrlKey: false, metaKey: false, shiftKey: false, button: 0, ...patch });

describe("openRow", () => {
  it("opens the page on a plain click", () => {
    const push = vi.fn();
    const open = vi.fn();

    openRow(click(), "/fabric/purchases/1", push, open);

    expect(push).toHaveBeenCalledWith("/fabric/purchases/1");
    expect(open).not.toHaveBeenCalled();
  });

  it("opens a new tab on Ctrl, Cmd or middle click", () => {
    for (const patch of [{ ctrlKey: true }, { metaKey: true }, { button: 1 }]) {
      const push = vi.fn();
      const open = vi.fn();

      openRow(click(patch), "/fabric/purchases/1", push, open);

      expect(open).toHaveBeenCalledWith("/fabric/purchases/1", "_blank", "noopener");
      expect(push).not.toHaveBeenCalled();
    }
  });
});
