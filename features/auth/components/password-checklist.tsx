import { Check, Circle, X } from "lucide-react";

import { cn } from "@/lib/utils";

import { passwordRules, type PasswordContext } from "../lib/password-rules";

/**
 * The password rules, ticked off as the person types. Before anything is typed every rule is
 * neutral; after that each one is met (green) or not yet met (red).
 */
export function PasswordChecklist({ password, context }: { password: string; context?: PasswordContext }) {
  const typed = password.length > 0;

  return (
    <ul aria-label="Password requirements" className="grid gap-1 text-xs">
      {passwordRules(password, context).map((rule) => {
        const Icon = !typed ? Circle : rule.ok ? Check : X;
        return (
          <li
            key={rule.key}
            className={cn(
              "flex items-center gap-1.5",
              !typed ? "text-muted-foreground" : rule.ok ? "text-success" : "text-destructive",
            )}
          >
            <span className="flex size-3.5 shrink-0 items-center justify-center">
              <Icon aria-hidden className={typed ? "size-3.5" : "size-2"} strokeWidth={typed ? 2.75 : 2} />
            </span>
            <span>{rule.label}</span>
            {typed ? <span className="sr-only">{rule.ok ? " (met)" : " (not met)"}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
