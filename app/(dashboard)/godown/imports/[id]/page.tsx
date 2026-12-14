import type { Metadata } from "next";
import { Suspense } from "react";

import { ImportPage } from "@/features/godown/import-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Vendor import" };

export default function Page() {
  return (
    <Suspense>
      <ImportPage />
    </Suspense>
  );
}
