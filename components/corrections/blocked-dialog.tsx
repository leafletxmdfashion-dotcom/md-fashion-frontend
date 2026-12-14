"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ApiError } from "@/lib/api-client";

/** An edit the server refused because later entries depend on the record (409 BLOCKED). */
export function BlockedDialog({ error, onClose }: { error: ApiError | null; onClose: () => void }) {
  const blockers = error?.blockers ?? [];

  return (
    <Dialog open={Boolean(error)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Can&apos;t save this change yet</DialogTitle>
          <DialogDescription>{error?.message}</DialogDescription>
        </DialogHeader>
        {blockers.length ? (
          <div className="grid gap-2">
            <p className="text-[13px] text-muted-foreground">
              These entries use it. Change or delete them first, then try again.
            </p>
            <ul className="grid gap-1 rounded-md border p-1">
              {blockers.map((blocker) => (
                <li key={`${blocker.kind}:${blocker.id}`}>
                  <Link
                    href={blocker.href}
                    className="block rounded-sm px-2.5 py-2 text-[13px] font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {blocker.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
