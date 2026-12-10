import { describe, expect, it } from "vitest";

import { postsSeasonWork } from "./season-work";

describe("postsSeasonWork", () => {
  it("covers every write that posts dated work, and the actions on it", () => {
    const writes: [string, string][] = [
      ["post", "/fabrics/inwards"],
      ["post", "/fabrics/inwards/abc/reverse"],
      ["post", "/fabrics/inwards/abc/bill"],
      ["post", "/fabrics/abc/adjustments"],
      ["post", "/production-lots"],
      ["patch", "/production-lots/abc"],
      ["post", "/production-lots/abc/cutting-batches"],
      ["put", "/cutting-batches/abc"],
      ["delete", "/cutting-batches/abc"],
      ["post", "/cutting-batches/abc/issue"],
      ["post", "/cutting-batches/abc/finalize"],
      ["post", "/cutting-batches/abc/reverse"],
      ["post", "/stitching/issues"],
      ["post", "/stitching/issues/abc/receipts"],
      ["post", "/stitching/receipts/abc/reverse"],
      ["put", "/stitching/rework/abc"],
      ["post", "/stitching/rework/abc/resolve"],
      ["post", "/wastage/entries"],
      ["post", "/packing/entries"],
      ["post", "/packing/entries/abc/rate"],
      ["post", "/godown/imports"],
      ["post", "/godown/dispatches"],
      ["post", "/godown/adjustments"],
      ["post", "/payments/entries"],
      ["post", "/payments/entries/abc/reverse"],
      ["post", "/costing/lots/abc/costs"],
      ["post", "/costing/lots/abc/complete"],
      ["POST", "fabrics/inwards?x=1"],
    ];

    for (const [method, path] of writes) expect(postsSeasonWork(method, path), `${method} ${path}`).toBe(true);
  });

  it("leaves reads, previews and everything outside a season alone", () => {
    const others: [string, string][] = [
      ["get", "/fabrics/inwards"],
      ["get", "/stitching/issues"],
      ["post", "/cutting-batches/preview"],
      ["post", "/seasons"],
      ["post", "/seasons/abc/end"],
      ["patch", "/auth/me"],
      ["post", "/auth/logout"],
      ["put", "/fabrics/abc"],
      ["post", "/karigars"],
      ["put", "/karigars/abc"],
      ["post", "/teams"],
      ["post", "/payments/kinds"],
      ["post", "/articles/merge"],
      ["put", "/settings"],
      ["post", "/users/invitations"],
      ["put", "/access/abc"],
    ];

    for (const [method, path] of others) expect(postsSeasonWork(method, path), `${method} ${path}`).toBe(false);
  });
});
