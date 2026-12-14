// Mirrors the API policy (md_backend/src/modules/auth/password.ts); keep both in step.
// The API re-checks on submit, so a drift here costs only a slower error, never a weak password.
export const PASSWORD_MIN_LENGTH = 6;

const RUNS = ["0123456789", "abcdefghijklmnopqrstuvwxyz", "qwertyuiop", "asdfghjkl", "zxcvbnm"];
const COMMON = new Set([
  "password", "passw0rd", "p@ssw0rd", "password1", "password12", "password123", "iloveyou", "welcome",
  "welcome1", "welcome123", "letmein", "admin", "admin123", "administrator", "abc123", "abc12345", "123123",
  "123321", "112233", "121212", "123qwe", "qwe123", "1q2w3e", "1q2w3e4r", "1qaz2wsx", "qwerty123",
  "changeme", "trustno1", "sunshine", "princess", "football", "baseball", "monkey", "dragon", "master",
  "superman", "michael", "computer", "whatever", "garment", "garments", "nepal123", "kathmandu",
]);

export interface PasswordContext {
  email?: string | null;
  phone?: string | null;
  name?: string | null;
}

export interface PasswordRule {
  key: "length" | "repeat" | "run" | "common" | "personal";
  label: string;
  ok: boolean;
}

function isRun(lowered: string): boolean {
  return RUNS.some((run) => run.includes(lowered) || [...run].reverse().join("").includes(lowered));
}

function isPersonal(password: string, lowered: string, { email, phone, name }: PasswordContext): boolean {
  const mail = email?.trim().toLowerCase();
  const local = mail?.split("@")[0];
  const digits = phone?.replace(/\D/g, "");
  return Boolean(
    (mail && (lowered === mail || (local && local.length >= 4 && lowered === local))) ||
    (digits && /^[\d\s+()-]+$/.test(password) && password.replace(/\D/g, "") === digits) ||
    (name?.trim() && lowered === name.trim().toLowerCase()),
  );
}

/** Each rule a new password must pass, in the order they are shown. */
export function passwordRules(password: string, context: PasswordContext = {}): PasswordRule[] {
  const value = password.normalize("NFKC");
  const lowered = value.toLowerCase();
  const rules: PasswordRule[] = [
    { key: "length", label: `At least ${PASSWORD_MIN_LENGTH} characters`, ok: value.length >= PASSWORD_MIN_LENGTH },
    { key: "repeat", label: "Not one character repeated (like 999999)", ok: !/^(.)\1+$/.test(value) },
    { key: "run", label: "Not a run of keys (like 123456 or abcdef)", ok: !value || !isRun(lowered) },
    {
      key: "common",
      label: "Not a well-known password (like password123)",
      ok: !COMMON.has(lowered) && !COMMON.has(lowered.replace(/[\d\W_]+$/, "")),
    },
  ];
  if (context.email || context.phone || context.name) {
    rules.push({ key: "personal", label: "Not their own phone, email or name", ok: !isPersonal(value, lowered, context) });
  }
  return rules;
}

/** The first rule a password breaks, worded as an error, or null when it passes. */
export function passwordProblem(password: string, context: PasswordContext = {}): string | null {
  const broken = passwordRules(password, context).find((rule) => !rule.ok);
  if (!broken) return null;
  if (broken.key === "length") return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  return `Choose a password that is ${broken.label.charAt(0).toLowerCase()}${broken.label.slice(1)}.`;
}
