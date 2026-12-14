import type { Metadata } from "next";
import { Suspense } from "react";

import { FabricDetailPage } from "@/features/fabric/components/fabric-detail-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Fabric" };

export default function Page() {
  return (
    <Suspense>
      <FabricDetailPage />
    </Suspense>
  );
}
