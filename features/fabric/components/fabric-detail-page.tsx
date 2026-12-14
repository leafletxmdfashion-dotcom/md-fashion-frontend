"use client";

import { ArrowUpRight, History, PackagePlus, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { ActivityPanel, DetailPage, DetailState } from "@/components/detail/detail-page";
import { PANEL_PAGE_SIZES, PanelTable, panelPaging } from "@/components/detail/panel-table";
import { DetailList, DetailRow } from "@/components/detail-list";
import { ActionMenu } from "@/components/row-menu";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { useSeason } from "@/features/seasons/season-context";
import { Panel, Pill } from "@/features/seasons/season-ui";

import { useFabric, useFabricOverview, useInwards } from "../hooks/use-fabric";
import { formatDate, formatMoney, formatQty, inwardNumber, stockState, UNIT_LABEL } from "../lib/format";
import { EditFabricDialog } from "./edit-fabric-dialog";
import { InwardFormDialog } from "./inward-form-dialog";

const BACK = { href: "/fabric/ledger", label: "Stock & ledger" };
const FIRST_PAGE = { page: 1, pageSize: PANEL_PAGE_SIZES[0] as number };

const STOCK_PILL = {
  out: <Pill tone="danger">Out of stock</Pill>,
  low: <Pill tone="warning">Needs reorder</Pill>,
  ok: <Pill tone="success">In stock</Pill>,
};

/** One fabric: stock, average rate and value, this season's flow, its purchases and the lots cut from it. */
export function FabricDetailPage() {
  const { fabricId } = useParams<{ fabricId: string }>();
  const { data: user } = useCurrentUser();
  const query = useFabric(fabricId);
  const overview = useFabricOverview(fabricId);
  const [purchasePage, setPurchasePage] = useState(FIRST_PAGE);
  const [lotPage, setLotPage] = useState(FIRST_PAGE);
  const purchases = useInwards({ fabricId, ...purchasePage });
  const view = useSeason();
  const [dialog, setDialog] = useState<"purchase" | "edit" | null>(null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  if (!query.data) {
    return (
      <DetailState
        title="Fabric"
        back={BACK}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const fabric = query.data;
  const unit = UNIT_LABEL[fabric.unit];
  const showPrice = hasPermission(user, "costing.view");
  const season = overview.data;
  const provisional = (season?.pendingBills ?? 0) > 0;
  const stock = {
    label: "In stock",
    value: formatQty(fabric.balance, fabric.unit),
    emphasis: true,
  };
  const bought = {
    label: "Bought this season",
    value: season ? formatQty(season.bought, fabric.unit) : "…",
  };
  const list = purchases.data;
  const allPurchases = `/fabric/purchases?fabricId=${fabric.id}`;

  return (
    <DetailPage
      title={fabric.name}
      status={STOCK_PILL[stockState(fabric)]}
      subtitle={
        <>
          <span className="font-mono">{fabric.code}</span> · bought in {fabric.unit === "KG" ? "kilograms" : "metres"}
        </>
      }
      back={BACK}
      actions={
        <>
          {hasPermission(user, "fabric.inward") ? (
            <Button onClick={() => setDialog("purchase")}>
              <Plus aria-hidden />
              Add purchase
            </Button>
          ) : null}
          {hasPermission(user, "fabric.manage") ? (
            <Button variant="outline" onClick={() => setDialog("edit")}>
              <Pencil aria-hidden />
              Edit
            </Button>
          ) : null}
          <ActionMenu
            label={`More actions for ${fabric.name}`}
            items={[
              {
                group: "goto",
                label: "Open stock ledger",
                icon: History,
                href: `/fabric/ledger?fabric=${fabric.id}`,
              },
              {
                group: "goto",
                label: "All purchases of this fabric",
                icon: PackagePlus,
                href: allPurchases,
              },
            ]}
          />
        </>
      }
      // Four tiles with prices (season use folded into Bought), three without: never a lone tile.
      metrics={
        showPrice
          ? [
              stock,
              {
                label: "Average rate",
                value: fabric.avgRate === null ? "—" : formatMoney(fabric.avgRate),
                unit: fabric.avgRate === null ? undefined : `/${unit}`,
                hint: provisional
                  ? `Provisional: ${season!.pendingBills} bill${season!.pendingBills === 1 ? "" : "s"} still to come`
                  : "Billed purchases only",
                tone: provisional ? "warning" : "default",
              },
              {
                label: "Stock value",
                value: fabric.stockValue === null ? "—" : formatMoney(fabric.stockValue),
                hint: "In stock × average rate",
              },
              {
                ...bought,
                hint: season ? `${formatQty(season.used, fabric.unit)} used by cutting` : undefined,
              },
            ]
          : [
              stock,
              bought,
              {
                label: "Used by cutting",
                value: season ? formatQty(season.used, fabric.unit) : "…",
                hint: "This season",
              },
            ]
      }
      aside={
        <>
          <Panel id="fabric-details" title="Details">
            <DetailList>
              <DetailRow label="Code">
                <span className="font-mono text-xs">{fabric.code}</span>
              </DetailRow>
              <DetailRow label="Unit">{fabric.unit === "KG" ? "Kilograms (kg)" : "Metres (m)"}</DetailRow>
              <DetailRow label="Reorder level">
                {fabric.lowStockThreshold === null ? null : formatQty(fabric.lowStockThreshold, fabric.unit)}
              </DetailRow>
              <DetailRow label="First bought">{formatDate(fabric.createdAt.slice(0, 10))}</DetailRow>
              <DetailRow label="Description">{fabric.description}</DetailRow>
            </DetailList>
          </Panel>
          <ActivityPanel kind="fabric" id={fabric.id} />
        </>
      }
    >
      <Panel
        id="fabric-purchases"
        title="Purchases"
        description="Every purchase of this fabric, newest first, from every season. Deleted ones are left out."
        action={
          <Button variant="outline" size="sm" render={<Link href={allPurchases} />}>
            View all
            <ArrowUpRight aria-hidden />
          </Button>
        }
      >
        {!list ? (
          <Skeleton className="h-40 rounded-lg" />
        ) : list.inwards.length === 0 ? (
          <EmptyState icon={PackagePlus} title="No purchases" description="This fabric has no live purchase." />
        ) : (
          <PanelTable pagination={panelPaging(purchasePage, setPurchasePage, list.total)}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Purchase</TableHead>
                  <TableHead>Received</TableHead>
                  <TableHead className="hidden sm:table-cell">Supplier</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  {showPrice ? <TableHead className="hidden text-right md:table-cell">Rate</TableHead> : null}
                  <TableHead className="hidden text-right sm:table-cell">Bill</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.inwards.map((inward) => (
                  // The number is the link; its overlay makes the whole row clickable.
                  <TableRow key={inward.id} className="relative hover:bg-muted/50">
                    <TableCell>
                      <Link
                        href={`/fabric/purchases/${inward.id}`}
                        className="font-mono text-xs font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                      >
                        {inwardNumber(inward.number)}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(inward.inwardDate)}
                      {/* Bought in an earlier season: its stock was carried into this one. */}
                      {view?.season && !view.archive && inward.seasonId !== view.season.id ? (
                        <Pill tone="info" className="ml-2">
                          Carried in
                        </Pill>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden max-w-48 truncate text-muted-foreground sm:table-cell">
                      {inward.supplier ?? "—"}
                    </TableCell>
                    <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">
                      {formatQty(inward.quantity, fabric.unit)}
                    </TableCell>
                    {showPrice ? (
                      <TableCell className="hidden text-right whitespace-nowrap tabular-nums md:table-cell">
                        {inward.rate === null ? "—" : `${formatMoney(inward.rate)}/${unit}`}
                      </TableCell>
                    ) : null}
                    <TableCell className="hidden text-right sm:table-cell">
                      {inward.billStatus === "PENDING" ? (
                        <Pill tone="warning">Pending</Pill>
                      ) : (
                        <Pill tone="success">Billed</Pill>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </PanelTable>
        )}
      </Panel>

      <Panel
        id="fabric-lots"
        title="Cut into lots"
        description="This season: fabric issued to cutting, less what came back."
      >
        {!season ? (
          <Skeleton className="h-24 rounded-lg" />
        ) : season.lots.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Not cut this season. Lots cut from this fabric show here.</p>
        ) : (
          <PanelTable pagination={panelPaging(lotPage, setLotPage, season.lots.length)}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lot</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead className="hidden sm:table-cell">Status</TableHead>
                  <TableHead className="text-right">Used</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {season.lots
                  .slice((lotPage.page - 1) * lotPage.pageSize, lotPage.page * lotPage.pageSize)
                  .map((lot) => (
                    <TableRow key={lot.id} className={showPrice ? "relative hover:bg-muted/50" : undefined}>
                      <TableCell className="font-medium">
                        {showPrice ? (
                          <Link
                            href={`/costing/${lot.id}`}
                            className="outline-none after:absolute after:inset-0 focus-visible:underline"
                          >
                            {lot.lotNumber}
                          </Link>
                        ) : (
                          lot.lotNumber
                        )}
                      </TableCell>
                      <TableCell className="max-w-48 truncate">{lot.article}</TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {lot.status === "COMPLETED" ? <Pill>Completed</Pill> : <Pill tone="info">In progress</Pill>}
                      </TableCell>
                      <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">
                        {formatQty(lot.used, fabric.unit)}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </PanelTable>
        )}
      </Panel>

      {dialog === "purchase" ? <InwardFormDialog open onOpenChange={close} defaultFabricName={fabric.name} /> : null}
      {dialog === "edit" ? <EditFabricDialog open onOpenChange={close} fabricId={fabric.id} /> : null}
    </DetailPage>
  );
}
