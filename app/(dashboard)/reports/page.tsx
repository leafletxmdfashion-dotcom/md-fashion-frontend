import type { Metadata } from "next";
import { Suspense } from "react";

import { ReportsPage } from "@/features/reports/reports-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Reports" };

// The open report and its filters live in the query string, hence the Suspense boundary.
export default function Page() {
  return (
    <Suspense>
      <ReportsPage />
    </Suspense>
  );
}
