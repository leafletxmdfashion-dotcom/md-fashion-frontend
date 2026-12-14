import { z } from "zod";

import { PASSWORD_MIN_LENGTH, passwordProblem } from "../lib/password-rules";

// Client-side checks are for fast feedback only; the API re-validates everything.
export { PASSWORD_MIN_LENGTH };
export const PASSWORD_MAX_LENGTH = 128;

const email = z
  .string()
  .trim()
  .min(1, "Email is required.")
  .max(254, "Email is too long.")
  .email("Enter a valid email address.");

const newPassword = z
  .string()
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters.`)
  .superRefine((value, ctx) => {
    const problem = passwordProblem(value);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });

const name = z.string().trim().min(1, "Name is required.").max(100, "Name is too long.");

function confirmMatches<T extends { newPassword: string; confirmPassword: string }>(value: T, ctx: z.RefinementCtx) {
  if (value.newPassword !== value.confirmPassword) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["confirmPassword"],
      message: "Passwords do not match.",
    });
  }
}

export const loginSchema = z.object({
  // Email or phone; the server decides which by the @.
  identifier: z.string().trim().min(1, "Enter your email or phone.").max(254, "Too long."),
  password: z.string().min(1, "Password is required.").max(PASSWORD_MAX_LENGTH, "Password is too long."),
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({ newPassword, confirmPassword: z.string() }).superRefine(confirmMatches);

export const acceptInvitationSchema = z
  .object({ name, newPassword, confirmPassword: z.string() })
  .superRefine(confirmMatches);

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required."),
    newPassword,
    confirmPassword: z.string(),
  })
  .superRefine((value, ctx) => {
    confirmMatches(value, ctx);
    if (value.currentPassword && value.newPassword === value.currentPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["newPassword"],
        message: "New password must differ from the current password.",
      });
    }
  });

export const profileSchema = z.object({ name });

export type LoginValues = z.infer<typeof loginSchema>;
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
export type AcceptInvitationValues = z.infer<typeof acceptInvitationSchema>;
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
export type ProfileValues = z.infer<typeof profileSchema>;
