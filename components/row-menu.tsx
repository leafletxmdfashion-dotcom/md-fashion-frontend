"use client";

import { ArrowUpRight, MoreHorizontal, Pencil, Trash2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// One ⋯ menu for every table and detail page, always in the same order so people learn it once:
// Open · Go to · workflow steps · — · Edit · Delete (red, last).

export type RowActionGroup = "open" | "goto" | "workflow" | "edit" | "delete";

export interface RowAction {
  group: RowActionGroup;
  label: string;
  icon?: LucideIcon;
  href?: string;
  onSelect?: () => void;
  /** Left out (no permission, or never applies to this row's state). Never shown disabled without a reason. */
  hidden?: boolean;
}

const ORDER: RowActionGroup[] = ["open", "goto", "workflow", "edit", "delete"];
const DEFAULT_ICON: Partial<Record<RowActionGroup, LucideIcon>> = { open: ArrowUpRight, edit: Pencil, delete: Trash2 };

/** Visible actions in the fixed order, as two blocks: viewing and working, then changing. */
export function orderRowActions(items: RowAction[]): RowAction[][] {
  const shown = items
    .filter((item) => !item.hidden)
    .sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));
  const changing = (item: RowAction) => item.group === "edit" || item.group === "delete";

  return [shown.filter((item) => !changing(item)), shown.filter(changing)].filter((block) => block.length > 0);
}

export function RowMenuItems({ items }: { items: RowAction[] }) {
  return orderRowActions(items).map((block, index) => (
    <Fragment key={block[0]!.group}>
      {index > 0 ? <DropdownMenuSeparator /> : null}
      {block.map((item) => {
        const Icon = item.icon ?? DEFAULT_ICON[item.group];
        const content = (
          <>
            {Icon ? <Icon aria-hidden /> : null}
            {item.label}
          </>
        );

        return (
          <DropdownMenuItem
            key={item.label}
            variant={item.group === "delete" ? "destructive" : "default"}
            {...(item.href ? { render: <Link href={item.href} /> } : { onClick: item.onSelect })}
          >
            {content}
          </DropdownMenuItem>
        );
      })}
    </Fragment>
  ));
}

/** A standalone ⋯ button with the standard menu (detail page headers, cards). */
export function ActionMenu({ items, label }: { items: RowAction[]; label: string }) {
  if (!orderRowActions(items).length) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label={label} />}>
        <MoreHorizontal aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <RowMenuItems items={items} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
