import type { Metadata } from "next";
import { Suspense } from "react";

import { LotCostPage } from "@/features/costing/lot-cost-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Lot cost" };

// Client view: reads the lot id and ?do= from the URL, hence the Suspense boundary.
export default function Page() {
  return (
    <Suspense>
      <LotCostPage />
    </Suspense>
  );
}
