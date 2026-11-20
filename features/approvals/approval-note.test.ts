import { describe, expect, it } from "vitest";

import { needsApproval } from "./approval-note";

const rules = { approveAdjustments: true, approveReversals: false };

describe("needsApproval", () => {
  it("follows the matching rule for everyone but the Owner", () => {
    expect(needsApproval("MANAGER", rules, "adjustment")).toBe(true);
    expect(needsApproval("MANAGER", rules, "reversal")).toBe(false);
    expect(needsApproval("OWNER", rules, "adjustment")).toBe(false);
  });

  it("says nothing until the user and settings have loaded", () => {
    expect(needsApproval(undefined, rules, "adjustment")).toBe(false);
    expect(needsApproval("MANAGER", undefined, "adjustment")).toBe(false);
  });
});
