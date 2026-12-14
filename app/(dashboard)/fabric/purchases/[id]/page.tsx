import type { Metadata } from "next";
import { Suspense } from "react";

import { PurchasePage } from "@/features/fabric/components/purchase-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Purchase" };

export default function Page() {
  return (
    <Suspense>
      <PurchasePage />
    </Suspense>
  );
}
