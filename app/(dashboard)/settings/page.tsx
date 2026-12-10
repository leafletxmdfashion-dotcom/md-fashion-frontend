import type { Metadata } from "next";
import { Suspense } from "react";

import { SettingsPage } from "@/features/settings/settings-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Settings" };

// The open tab lives in the query string, hence the Suspense boundary.
export default function Page() {
  return (
    <Suspense>
      <SettingsPage />
    </Suspense>
  );
}
