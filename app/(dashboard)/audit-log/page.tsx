import type { Metadata } from "next";
import { Suspense } from "react";

import { AuditPage } from "@/features/audit/audit-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Audit Log" };

// Filters, paging and the open event live in the query string, hence the Suspense boundary.
export default function Page() {
  return (
    <Suspense>
      <AuditPage />
    </Suspense>
  );
}
