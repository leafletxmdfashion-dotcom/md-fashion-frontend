import { notFound } from "next/navigation";

// Any address inside the app with no page of its own shows (dashboard)/not-found.tsx,
// so the sidebar and a way back stay on screen. Every sidebar module has a real page now.
export default function UnknownPage(): never {
  notFound();
}
