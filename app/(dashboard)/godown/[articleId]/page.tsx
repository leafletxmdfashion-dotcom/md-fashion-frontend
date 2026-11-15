import type { Metadata } from "next";
import { Suspense } from "react";

import { GodownItemPage } from "@/features/godown/item-page";

// Rendered only after AuthGuard confirms the session; see app/(dashboard)/users/page.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Godown item" };

// Client view: reads the item id and its tab from the URL, hence the Suspense boundary.
export default function Page() {
  return (
    <Suspense>
      <GodownItemPage />
    </Suspense>
  );
}
