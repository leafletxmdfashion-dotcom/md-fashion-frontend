"use client";

import { AlertTriangle, ArrowRight, CheckCircle2, ChevronRight, ClipboardCheck, Info, Loader2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { DetailList, DetailRow } from "@/components/detail-list";
import { Field } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { ListPagination } from "@/components/list-pagination";
import { Page } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsCount, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { useSettings } from "@/features/settings/settings.api";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import {
  useApprovals,
  useApprove,
  useCancelRequest,
  useReject,
  type ApprovalRequest,
  type ApprovalStatus,
} from "./approvals.api";

const STATUS: Record<ApprovalStatus, { label: string; tone: "warning" | "success" | "danger" | "neutral" }> = {
  PENDING: { label: "Pending", tone: "warning" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

const when = (at: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(
    new Date(at),
  );

/** "Posted → Reversed (…)" with the arrow drawn. */
function Change({ text }: { text: string }) {
  const [before, after] = text.split(" → ");

  return after === undefined ? (
    <span>{text}</span>
  ) : (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground line-through decoration-muted-foreground/40">{before}</span>
      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="becomes" />
      <span className="font-medium">{after}</span>
    </span>
  );
}

function Review({
  request,
  canDecide,
  onClose,
}: {
  request: ApprovalRequest;
  canDecide: boolean;
  onClose: () => void;
}) {
  const { data: user } = useCurrentUser();
  const approve = useApprove();
  const reject = useReject();
  const cancel = useCancelRequest();
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const mine = request.requestedBy.id === user?.id;
  const pending = request.status === "PENDING";
  const busy = approve.isPending || reject.isPending || cancel.isPending;

  const run = async (action: "approve" | "reject" | "cancel") => {
    setError(null);

    if (action === "reject" && comment.trim().length < 3)
      return setError("Say why you reject it (at least 3 characters).");

    try {
      if (action === "approve") await approve.mutateAsync({ id: request.id, comment: comment.trim() || null });
      else if (action === "reject") await reject.mutateAsync({ id: request.id, comment: comment.trim() });
      else await cancel.mutateAsync({ id: request.id });

      toast.success(
        action === "approve"
          ? `Approved: ${request.title}. The correction is done.`
          : action === "reject"
            ? `Rejected: ${request.title}.`
            : "Request cancelled.",
      );
      onClose();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save the decision.");
    }
  };

  return (
    <>
      <SheetHeader>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">AP-{String(request.number).padStart(4, "0")}</span>
          <StatusChip tone={STATUS[request.status].tone}>{STATUS[request.status].label}</StatusChip>
        </div>
        <SheetTitle>{request.typeLabel}</SheetTitle>
        <SheetDescription>{request.title}</SheetDescription>
      </SheetHeader>
      <SheetBody className="grid content-start gap-5 text-[13px]">
        <div className="rounded-lg border bg-muted/30 p-3">
          <p className="mb-1 text-xs font-medium text-muted-foreground">Change</p>
          <Change text={request.change} />
        </div>
        {request.lastError && pending ? (
          <div className="flex gap-2 rounded-lg border border-warning/40 bg-warning-soft/50 p-3">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <p>
              <span className="font-medium">Could not be approved: </span>
              {request.lastError} It is still pending: reject it, or fix the record and approve again.
            </p>
          </div>
        ) : null}
        <DetailList>
          <DetailRow label="Reason">{request.reason}</DetailRow>
          <DetailRow label="Asked by">
            {request.requestedBy.name} · {when(request.requestedAt)}
          </DetailRow>
          {request.decidedAt ? (
            <DetailRow label={request.status === "CANCELLED" ? "Cancelled" : "Decided by"}>
              {request.decidedBy ?? "—"} · {when(request.decidedAt)}
            </DetailRow>
          ) : null}
          {request.comment ? <DetailRow label="Comment">{request.comment}</DetailRow> : null}
        </DetailList>

        {pending && (canDecide || mine) ? (
          <div className="grid gap-3 border-t pt-4">
            {error ? <FormAlert>{error}</FormAlert> : null}
            {canDecide && !mine ? (
              <>
                <Field id="approval-comment" label="Comment" description="Needed to reject; optional to approve">
                  <Textarea
                    id="approval-comment"
                    rows={2}
                    maxLength={500}
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                  />
                </Field>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" disabled={busy} onClick={() => void run("reject")}>
                    {reject.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <X aria-hidden />}
                    Reject
                  </Button>
                  <Button disabled={busy} onClick={() => void run("approve")}>
                    {approve.isPending ? (
                      <Loader2 className="animate-spin" aria-hidden />
                    ) : (
                      <CheckCircle2 aria-hidden />
                    )}
                    Approve and apply
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Approving makes the correction now, exactly as if it were done on its own screen.
                </p>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-muted-foreground">
                  {mine ? "Waiting for an approver. You can withdraw it." : "Only approvers decide requests."}
                </p>
                {mine ? (
                  <Button variant="outline" disabled={busy} onClick={() => void run("cancel")}>
                    {cancel.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                    Cancel request
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </SheetBody>
    </>
  );
}

const TABS = ["PENDING", "APPROVED", "REJECTED", "ALL"] as const;

const head = "text-[11px] tracking-wider uppercase";

export function ApprovalsPage() {
  const url = useUrlFilters(["status"]);
  const settings = useSettings();
  const { data: user } = useCurrentUser();
  const status = url.filters.status || "PENDING";
  const list = useApprovals({
    status: status === "ALL" ? undefined : status,
    page: url.page,
    pageSize: url.pageSize,
  });
  const [open, setOpen] = useState<string | null>(null);
  const data = list.data;
  const selected = data?.requests.find((request) => request.id === open) ?? null;
  const rulesOff = settings.data && !settings.data.approveAdjustments && !settings.data.approveReversals;

  return (
    <Page
      title="Approvals"
      description="Corrections to posted records that need a second person. Approving makes the correction; nothing is edited silently."
    >
      <div className="grid gap-4">
        {rulesOff ? (
          <p className="flex items-start gap-2 rounded-lg border bg-card px-4 py-3 text-[13px] text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              Approval rules are off, so corrections happen at once.{" "}
              {hasPermission(user, "settings.manage") ? (
                <Link href="/settings" className="font-medium text-link underline-offset-4 hover:underline">
                  Turn them on in Settings
                </Link>
              ) : (
                "The owner can turn them on in Settings."
              )}
            </span>
          </p>
        ) : null}

        <Tabs value={status} onValueChange={(next) => url.setFilters({ status: next === "PENDING" ? "" : String(next) })}>
          <TabsList>
            {TABS.map((value) => (
              <TabsTrigger key={value} value={value}>
                {value === "ALL" ? "All" : STATUS[value].label}
                {value === "PENDING" ? <TabsCount value={data?.counts.PENDING} label="waiting" /> : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="overflow-hidden rounded-lg border bg-card">
          {list.isError ? (
            <ErrorState title="Could not load requests" error={list.error} onRetry={() => void list.refetch()} />
          ) : !data ? (
            <div className="grid gap-2 p-4" aria-busy>
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} className="h-12" />
              ))}
            </div>
          ) : data.requests.length === 0 ? (
            <EmptyState
              icon={ClipboardCheck}
              title={status === "PENDING" ? "Nothing waiting" : "No requests here"}
              description={
                data.canDecide
                  ? "Requests to reverse or adjust posted records appear here for you to decide."
                  : "Corrections you ask for appear here until an approver decides them."
              }
            />
          ) : (
            <>
              <Table className={cn("min-w-[860px] text-[13px]", list.isPlaceholderData && "opacity-60")}>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={head}>No.</TableHead>
                    <TableHead className={head}>Request</TableHead>
                    <TableHead className={head}>Change</TableHead>
                    <TableHead className={head}>Reason</TableHead>
                    <TableHead className={head}>Asked by</TableHead>
                    <TableHead className={head}>Status</TableHead>
                    <TableHead className="w-10" aria-label="Open" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.requests.map((request) => (
                    <TableRow
                      key={request.id}
                      tabIndex={0}
                      aria-label={`Open ${request.typeLabel}: ${request.title}`}
                      className="cursor-pointer align-top focus-visible:bg-accent/60 focus-visible:outline-none"
                      onClick={() => setOpen(request.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setOpen(request.id);
                        }
                      }}
                    >
                      <TableCell className="py-3 font-mono text-xs">
                        AP-{String(request.number).padStart(4, "0")}
                      </TableCell>
                      <TableCell className="py-3">
                        <p className="font-medium">{request.typeLabel}</p>
                        <p className="text-xs text-muted-foreground">{request.title}</p>
                      </TableCell>
                      <TableCell className="max-w-72 py-3 whitespace-normal">
                        <Change text={request.change} />
                        {request.lastError && request.status === "PENDING" ? (
                          <p className="mt-1 flex items-center gap-1 text-xs text-warning">
                            <AlertTriangle className="size-3" aria-hidden /> Could not be applied
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-64 py-3 whitespace-normal text-muted-foreground">
                        {request.reason}
                      </TableCell>
                      <TableCell className="py-3">
                        {request.requestedBy.name}
                        <p className="text-xs text-muted-foreground">{when(request.requestedAt)}</p>
                      </TableCell>
                      <TableCell className="py-3">
                        <StatusChip tone={STATUS[request.status].tone}>{STATUS[request.status].label}</StatusChip>
                        {request.decidedBy && request.status !== "PENDING" ? (
                          <p className="mt-1 text-xs text-muted-foreground">by {request.decidedBy}</p>
                        ) : null}
                      </TableCell>
                      <TableCell className="py-3 text-muted-foreground">
                        <ChevronRight className="size-4" aria-hidden />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {data.total > url.pageSize ? (
                <div className="border-t px-3 py-2.5">
                  <ListPagination
                    page={url.page}
                    pageSize={url.pageSize}
                    total={data.total}
                    onPageChange={url.setPage}
                    onPageSizeChange={url.setPageSize}
                  />
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      <Sheet open={selected !== null} onOpenChange={(next) => (next ? undefined : setOpen(null))}>
        <SheetContent className="sm:max-w-lg">
          {selected ? (
            <Review
              key={selected.id}
              request={selected}
              canDecide={data?.canDecide ?? false}
              onClose={() => setOpen(null)}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
