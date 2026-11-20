import type { Metadata } from "next";
import { Suspense } from "react";

import { CostingPage } from "@/features/costing/costing-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Costing" };

// The picked lot, search and status live in the query string, hence the Suspense boundary.
export default function Page() {
  return (
    <Suspense>
      <CostingPage />
    </Suspense>
  );
}
