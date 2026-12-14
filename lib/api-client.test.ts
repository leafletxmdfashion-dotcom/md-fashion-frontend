import { AxiosError, type AxiosResponse } from "axios";
import { describe, expect, it } from "vitest";

import { toApiError } from "./api-client";

function response(status: number, data: unknown) {
  return { status, data, statusText: "", headers: {}, config: {} } as AxiosResponse;
}

describe("toApiError", () => {
  it("keeps the blockers of a BLOCKED error", () => {
    const blocker = { kind: "cuttingBatch", id: "1", label: "CUT-1 · L-1", href: "/cutting/1" };
    const err = new AxiosError("409", "ERR_BAD_REQUEST", undefined, undefined, response(409, {
      success: false,
      error: { code: "BLOCKED", message: "Cutting used this fabric.", blockers: [blocker] },
    }));

    const apiError = toApiError(err);

    expect(apiError).toMatchObject({ status: 409, code: "BLOCKED", message: "Cutting used this fabric." });
    expect(apiError.blockers).toEqual([blocker]);
  });
});
