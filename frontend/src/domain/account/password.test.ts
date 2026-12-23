import { describe, expect, it } from "vitest";
import { newPasswordProblem, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "./password";

describe("new password rule", () => {
  const current = "antiga123";

  it("accepts the length limits with a letter and a number", () => {
    expect(newPasswordProblem(`a1${"x".repeat(PASSWORD_MIN_LENGTH - 2)}`, current)).toBeNull();
    expect(newPasswordProblem(`a1${"x".repeat(PASSWORD_MAX_LENGTH - 2)}`, current)).toBeNull();
    expect(newPasswordProblem("ção-segura-9", current)).toBeNull();
  });

  it("refuses passwords outside the length limits", () => {
    expect(newPasswordProblem("a1bcde", current)).toMatch(/8 a 120/);
    expect(newPasswordProblem(`a1${"x".repeat(PASSWORD_MAX_LENGTH)}`, current)).toMatch(/8 a 120/);
  });

  it("requires a letter and a number", () => {
    expect(newPasswordProblem("somenteletras", current)).toMatch(/uma letra e um número/);
    expect(newPasswordProblem("1234567890", current)).toMatch(/uma letra e um número/);
  });

  it("refuses the current password", () => {
    expect(newPasswordProblem(current, current)).toMatch(/diferente da atual/);
  });
});
