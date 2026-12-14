"use client";

import type { ReactNode } from "react";

import { ListPagination } from "@/components/list-pagination";

/** Rows per page offered in a detail page's tables (smaller than a full list's). */
export const PANEL_PAGE_SIZES = [10, 25, 50] as const;

/**
 * A table filling its Panel edge to edge: a fixed-height body that scrolls under a sticky header,
 * so the card keeps its size as rows are added, with pagination and rows per page below.
 */
export function PanelTable({
  children,
  pagination,
}: {
  children: ReactNode;
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (pageSize: number) => void;
  };
}) {
  return (
    <div className="-m-4 min-w-0 sm:-m-5">
      <div className="text-[13px] [&_[data-slot=table-container]]:max-h-[22rem] [&_[data-slot=table-container]]:overflow-y-auto [&_[data-slot=table-container]]:overscroll-contain [&_td]:py-2.5 [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4 [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_thead]:bg-surface-subtle sm:[&_td:first-child]:pl-5 sm:[&_td:last-child]:pr-5 sm:[&_th:first-child]:pl-5 sm:[&_th:last-child]:pr-5">
        {children}
      </div>
      {pagination ? (
        <div className="border-t px-4 py-3 sm:px-5">
          <ListPagination {...pagination} pageSizes={PANEL_PAGE_SIZES} />
        </div>
      ) : null}
    </div>
  );
}

/** Page state for a PanelTable; a new page size starts again from page 1. */
export function panelPaging(
  state: { page: number; pageSize: number },
  set: (next: { page: number; pageSize: number }) => void,
  total: number,
) {
  return {
    ...state,
    total,
    onPageChange: (page: number) => set({ ...state, page }),
    onPageSizeChange: (pageSize: number) => set({ page: 1, pageSize }),
  };
}
