"use client";

import { useQuery } from "@tanstack/react-query";
import { Bell, CheckCircle2, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

interface Alert {
  key: string;
  label: string;
  count: number;
  href: string;
}

/** Header bell: work waiting on someone (approvals, rates, bills, low fabric), each a link to the list. */
export function AlertsBell() {
  const [open, setOpen] = useState(false);
  const alerts = useQuery({
    queryKey: ["approvals", "alerts"],
    queryFn: async ({ signal }) =>
      (await unwrap(api.get<ApiSuccess<{ items: Alert[] }>>("/approvals/alerts", { signal }))).items,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const items = alerts.data ?? [];
  const total = items.reduce((sum, item) => sum + item.count, 0);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={total > 0 ? `${total} things need attention` : "Nothing needs attention"}
            className="relative inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          />
        }
      >
        <Bell className="size-4.5" aria-hidden />
        {total > 0 ? (
          <span className="absolute top-1 right-1 min-w-4 rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white tabular-nums">
            {total > 99 ? "99+" : total}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-0 p-0">
        <p className="border-b px-4 py-2.5 text-[13px] font-semibold">Needs attention</p>
        {items.length === 0 ? (
          <p className="flex items-center gap-2 px-4 py-6 text-[13px] text-muted-foreground">
            <CheckCircle2 className="size-4 text-success" aria-hidden />
            All clear.
          </p>
        ) : (
          <ul className="p-1">
            {items.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-md px-3 py-2 text-[13px] hover:bg-muted"
                >
                  <span className="min-w-6 rounded-full bg-warning-soft px-1.5 text-center text-xs font-semibold text-warning tabular-nums">
                    {item.count}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
