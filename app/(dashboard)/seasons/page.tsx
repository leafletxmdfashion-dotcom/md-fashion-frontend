import type { Metadata } from "next";
import { Suspense } from "react";

import { SeasonsPage } from "@/features/seasons/seasons-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Seasons" };

// Client view (reads the signed-in user), like the other dashboard pages.
export default function Page() {
  return (
    <Suspense>
      <SeasonsPage />
    </Suspense>
  );
}
