import type { Metadata } from "next";
import { Suspense } from "react";

import { DispatchPage } from "@/features/godown/dispatch-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Dispatch" };

export default function Page() {
  return (
    <Suspense>
      <DispatchPage />
    </Suspense>
  );
}
