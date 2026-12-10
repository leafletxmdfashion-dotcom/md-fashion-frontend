"use client";

import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type * as React from "react";

import { AlertsBell } from "@/components/alerts-bell";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { navigation } from "@/config/navigation";
import { CalendarToggle } from "@/features/auth/components/calendar-choice";
import { SeasonBanner, SeasonSwitcher } from "@/features/seasons/season-switcher";

/** Section for the breadcrumb, from the sidebar config (longest matching href wins). */
function useTrail(title: string): { group?: string; href?: string } {
  const pathname = usePathname();
  if (pathname.startsWith("/account")) {
    return title === "Account" ? {} : { group: "Account", href: "/account" };
  }
  const match = navigation
    .flatMap((group) => group.items.map((item) => ({ group: group.title, href: item.href })))
    .filter((item) => item.href && (pathname === item.href || pathname.startsWith(`${item.href}/`)))
    .sort((a, b) => b.href!.length - a.href!.length)[0];
  return match?.group && match.group !== title ? { group: match.group } : {};
}

function Topbar({ title }: { title: string }) {
  const trail = useTrail(title);
  return (
    <header className="sticky top-0 z-20 flex h-14 print:hidden shrink-0 items-center gap-2 border-b bg-topbar/85 px-4 backdrop-blur-md sm:px-6 md:h-16 xl:px-7">
      <SidebarTrigger className="-ml-1.5 text-muted-foreground" title="Toggle sidebar (Ctrl+B)" />
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <nav aria-label="Breadcrumb" className="min-w-0">
        <ol className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          {trail.group ? (
            <>
              <li className="hidden truncate sm:block">
                {trail.href ? (
                  <Link href={trail.href} className="hover:text-foreground">
                    {trail.group}
                  </Link>
                ) : (
                  trail.group
                )}
              </li>
              <li aria-hidden className="hidden sm:block">
                <ChevronRight className="size-3.5" />
              </li>
            </>
          ) : null}
          <li aria-current="page" className="truncate font-medium text-foreground">
            {title}
          </li>
        </ol>
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <CalendarToggle />
        <SeasonSwitcher />
        <AlertsBell />
      </div>
    </header>
  );
}

/**
 * Standard page frame: sticky top bar with breadcrumb, then a full-width body with
 * equal padding on every side, opening with the page title, description and actions.
 */
export function Page({
  title,
  description,
  actions,
  back,
  showPageHeading = true,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** A detail page's way back to its list, shown left of the title. */
  back?: { href: string; label: string };
  /** Hide the standard heading when the page content provides its own primary title. */
  showPageHeading?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      <Topbar title={title} />
      <div className="grid w-full flex-1 content-start gap-6 p-4 sm:p-6 xl:p-7">
        <SeasonBanner />
        {showPageHeading ? <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          {/* The description wraps first, so actions keep their place at the top right. */}
          <div className="flex min-w-0 flex-1 basis-md items-start gap-3">
            {back ? (
              <Link
                href={back.href}
                aria-label={back.label}
                title={back.label}
                className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full border bg-card text-muted-foreground shadow-xs transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 sm:mt-1"
              >
                <ArrowLeft className="size-4" aria-hidden />
              </Link>
            ) : null}
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-bold text-foreground sm:text-2xl">{title}</h1>
              {description ? (
                <div className="mt-1 max-w-3xl text-[13px] text-pretty text-muted-foreground sm:text-sm">{description}</div>
              ) : null}
            </div>
          </div>
          {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </div> : null}
        <div className="min-w-0">{children}</div>
      </div>
    </>
  );
}

export function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-4 border-b py-8 first:pt-0 last:border-b-0 last:pb-0 md:grid-cols-[260px_1fr] md:gap-10">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {description ? <p className="mt-1 text-[13px] leading-5 text-muted-foreground">{description}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
