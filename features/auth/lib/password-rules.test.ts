import { describe, expect, it } from "vitest";

import { passwordProblem, passwordRules } from "./password-rules";

describe("password rules (mirror of the API policy)", () => {
  it("accepts short but not guessable passwords", () => {
    for (const ok of ["ram482", "Sita-2083", "blue tiger", "k9x2mq"]) expect(passwordProblem(ok), ok).toBeNull();
  });

  it("names the rule a guessable password breaks", () => {
    expect(passwordProblem("ab12")).toBe("Use at least 6 characters.");
    expect(passwordProblem("999999")).toMatch(/one character repeated/);
    expect(passwordProblem("654321")).toMatch(/run of keys/);
    expect(passwordProblem("Password1234")).toMatch(/well-known password/);
    expect(passwordProblem("9801234567", { phone: "980-1234567" })).toMatch(/own phone, email or name/);
  });

  it("shows the personal rule only when there is something personal to compare", () => {
    expect(passwordRules("x").map((rule) => rule.key)).toEqual(["length", "repeat", "run", "common"]);
    expect(passwordRules("x", { name: "Ram" }).at(-1)?.key).toBe("personal");
  });
});
