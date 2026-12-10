import type { Metadata } from "next";
import { Suspense } from "react";

import { SeasonSummaryPage } from "@/features/seasons/season-summary-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Season summary" };

// Client view: reads the season id from the URL, hence the Suspense boundary.
export default function Page() {
  return (
    <Suspense>
      <SeasonSummaryPage />
    </Suspense>
  );
}
