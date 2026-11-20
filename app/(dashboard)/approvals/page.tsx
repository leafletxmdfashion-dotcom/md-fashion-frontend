import type { Metadata } from "next";
import { Suspense } from "react";

import { ApprovalsPage } from "@/features/approvals/approvals-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Approvals" };

// The status tab lives in the query string, hence the Suspense boundary.
export default function Page() {
  return (
    <Suspense>
      <ApprovalsPage />
    </Suspense>
  );
}
