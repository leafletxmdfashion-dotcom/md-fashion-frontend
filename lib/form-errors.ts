import type { FieldValues, Path, UseFormReturn } from "react-hook-form";

import { ApiError } from "./api-client";

/**
 * Maps API validation details onto matching form fields; anything else becomes
 * the form-level `root.server` error. Messages come from the API, branching from codes.
 *
 * A detail key may name a top-level field ("name") or a field one group down: the API
 * says "password" for what the staff form holds as "login.password".
 */
export function applyServerError<T extends FieldValues>(error: unknown, form: UseFormReturn<T>): void {
  const apiError =
    error instanceof ApiError ? error : new ApiError(0, "UNKNOWN_ERROR", "Something went wrong. Please try again.");
  const values = form.getValues() as Record<string, unknown>;
  const unmapped: string[] = [];
  let mapped = false;

  for (const [key, messages] of Object.entries(apiError.details ?? {})) {
    if (!messages[0]) continue;
    const path = key in values ? key : nestedPath(values, key);
    if (path) {
      form.setError(path as Path<T>, { type: "server", message: messages[0] });
      mapped = true;
    } else {
      unmapped.push(messages[0]);
    }
  }
  // Say what is wrong, not only a generic "does not meet requirements".
  if (!mapped) form.setError("root.server", { type: apiError.code, message: unmapped[0] ?? apiError.message });
}

function nestedPath(values: Record<string, unknown>, key: string): string | null {
  for (const [group, value] of Object.entries(values)) {
    if (value && typeof value === "object" && !Array.isArray(value) && key in value) return `${group}.${key}`;
  }
  return null;
}
