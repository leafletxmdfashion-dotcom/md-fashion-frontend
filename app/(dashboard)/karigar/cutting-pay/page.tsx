import type { Metadata } from "next";
import { Suspense } from "react";

import { CuttingPayPage } from "@/features/seasons/cutting-pay-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Cutting pay" };

// Client view (reads the signed-in user and the season), like the other dashboard pages.
export default function Page() {
  return (
    <Suspense>
      <CuttingPayPage />
    </Suspense>
  );
}
