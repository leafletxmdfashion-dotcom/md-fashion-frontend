"use client";

import {
  ArrowUpRight,
  Boxes,
  CalendarDays,
  Calculator,
  Layers,
  MoveHorizontal,
  NotebookPen,
  Recycle,
  Ruler,
  Pencil,
  Shirt,
  Trash2,
  Undo2,
  UserRound,
  Weight,
} from "lucide-react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { DeleteDialog } from "@/components/corrections/delete-dialog";
import { ActivityPanel, DetailBanner, DetailPage } from "@/components/detail/detail-page";
import { PanelTable } from "@/components/detail/panel-table";
import { DetailList, DetailRow, InfoCard, InfoCards } from "@/components/detail-list";
import { ActionMenu } from "@/components/row-menu";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate } from "@/features/fabric/lib/format";
import { Equation, Panel, Pill } from "@/features/seasons/season-ui";
import { formatDateTime } from "@/lib/dates";

import { useDeleteCutting } from "../hooks/use-production";
import { BATCH_STATUS, cutNumber, kgText, lengthText, LOT_STATUS, moneyText } from "../lib/format";
import type { Batch } from "../types/production.types";
import { ButtonLink } from "./form-parts";

const BACK = { href: "/cutting", label: "Back to cutting" };

/**
 * A cutting that can no longer be edited (finalized or reversed), or one the user may only view:
 * its key figures, what was cut and from which rolls, the fabric reconciliation, who did what.
 */
export function BatchView({ batch }: { batch: Batch }) {
  const { data: user } = useCurrentUser();
  const [deleting, setDeleting] = useState(false);
  const remove = useDeleteCutting();
  const queryClient = useQueryClient();
  // Edit & delete, or Fix own entries (the server checks whose entry it is).
  const canDelete =
    (hasPermission(user, "cutting.reverse") || hasPermission(user, "corrections.self")) && batch.status === "FINALIZED";
  const canCost = hasPermission(user, "costing.view");
  const number = cutNumber(batch.number);
  const { lot, posted, costs, marker } = batch;
  const unit = lot.fabric.unit;
  const kg = (value: string | null | undefined) => kgText(value, unit);
  const forStitching = batch.outputs.reduce((sum, output) => sum + output.available, 0);
  // Cut from wastage: counted pieces only. No Thaan, Pala or store movement to show or edit.
  const fromWastage = batch.origin === "WASTAGE";

  return (
    <DetailPage
      title={number}
      back={BACK}
      status={
        <>
          <Pill tone={BATCH_STATUS[batch.status].tone}>{BATCH_STATUS[batch.status].label}</Pill>
          <Pill tone={LOT_STATUS[lot.status].tone}>Lot {LOT_STATUS[lot.status].label.toLowerCase()}</Pill>
        </>
      }
      subtitle={`Lot ${lot.lotNumber} · ${lot.article.name} · ${lot.fabric.name}`}
      actions={
        <>
          {canDelete && !fromWastage && lot.status === "ACTIVE" && hasPermission(user, "production.manage") ? (
            <ButtonLink href={`/cutting/${batch.id}?edit=1`} variant="outline">
              <Pencil aria-hidden />
              Edit
            </ButtonLink>
          ) : null}
          {canDelete ? (
            <Button variant="outline" onClick={() => setDeleting(true)}>
              <Trash2 aria-hidden />
              Delete cutting
            </Button>
          ) : null}
          <ActionMenu
            label={`More actions for ${number}`}
            items={[
              { group: "goto", label: `Open ${lot.fabric.name}`, icon: Layers, href: `/fabric/${lot.fabric.id}` },
              {
                group: "goto",
                label: `Pieces of ${lot.lotNumber} in stitching`,
                icon: Shirt,
                href: `/stitching?lotId=${lot.id}`,
              },
              {
                group: "goto",
                label: `Cost sheet of ${lot.lotNumber}`,
                icon: Calculator,
                href: `/costing/${lot.id}`,
                hidden: !canCost,
              },
            ]}
          />
        </>
      }
      banner={
        batch.replacedById ? (
          <DetailBanner tone="info" icon={Undo2} title="This is an earlier version of this cutting">
            It was edited{batch.reversal?.by ? ` by ${batch.reversal.by}` : ""}
            {batch.reversal ? ` on ${formatDateTime(batch.reversal.at)}` : ""}.{" "}
            <Link href={`/cutting/${batch.replacedById}`} className="font-medium underline">
              Open the current {number}
            </Link>
          </DetailBanner>
        ) : batch.reversal ? (
          <DetailBanner tone="danger" icon={Undo2} title="This cutting was deleted">
            {formatDateTime(batch.reversal.at)}
            {batch.reversal.by ? ` by ${batch.reversal.by}` : ""} · {batch.reversal.reason}. Its fabric went back to the
            store and its pieces were withdrawn.
          </DetailBanner>
        ) : null
      }
      metrics={
        posted
          ? [
              {
                label: "Pieces cut",
                value: posted.acceptedPieces.toLocaleString("en-US"),
                hint: `${forStitching.toLocaleString("en-US")} for stitching`,
                emphasis: true,
              },
              { label: "Pala", value: String(posted.pala), hint: `${kg(marker.activePalaKg)} each` },
              { label: "Fabric used", value: kg(posted.consumedKg), hint: `of ${kg(posted.issuedKg)} issued` },
              costs && {
                label: "Fabric cost",
                value: moneyText(costs.fabricCost),
                hint: costs.provisional ? "Provisional: bill pending" : undefined,
                tone: costs.provisional ? "warning" : "default",
              },
            ]
          : undefined
      }
      aside={
        <>
          <Panel id="cutting-record" title="Record">
            <DetailList>
              <DetailRow label="Entered">
                {formatDateTime(batch.createdAt)}
                {batch.createdBy ? <span className="block text-muted-foreground">by {batch.createdBy}</span> : null}
              </DetailRow>
              {posted ? (
                <DetailRow label="Finalized on">
                  {formatDateTime(posted.finalizedAt)}
                  {posted.finalizedBy ? (
                    <span className="block text-muted-foreground">by {posted.finalizedBy}</span>
                  ) : null}
                </DetailRow>
              ) : null}
              {posted ? <DetailRow label="Calculation">Version {posted.calculationVersion}</DetailRow> : null}
            </DetailList>
          </Panel>
          <ActivityPanel kind="cuttingBatch" id={batch.id} />
          {deleting ? (
            <DeleteDialog
              kind="cutting-batch"
              id={batch.id}
              title={`Delete cutting ${number}?`}
              confirmLabel="Delete cutting"
              onOpenChange={(open) => (open ? undefined : setDeleting(false))}
              onDelete={async (reason, season) => {
                await remove.mutateAsync({ id: batch.id, reason, ...season });
                toast.success(fromWastage ? `${number} deleted.` : `${number} deleted. Its fabric is back in the store.`);
                setDeleting(false);
              }}
              onUndone={(count) => {
                toast.success(`${number} and ${count - 1} linked entries deleted.`);
                void queryClient.invalidateQueries();
              }}
            />
          ) : null}
        </>
      }
    >
      <Panel id="cutting-details" title="Cutting details" description="The lot, who cut it, and how the Pala was set.">
        <InfoCards>
          <InfoCard icon={Boxes} label="Lot" hint={`Lot ${LOT_STATUS[lot.status].label.toLowerCase()}`}>
            <span className="font-mono">{lot.lotNumber}</span>
          </InfoCard>
          <InfoCard icon={Shirt} label="Item / design" hint={<span className="font-mono">{lot.article.code}</span>}>
            {lot.article.name}
          </InfoCard>
          {fromWastage ? (
            <InfoCard icon={Recycle} label="Cut from wastage" hint="No fabric taken from the store" wide>
              {batch.wastageSource?.batch ? (
                <Link href={`/cutting/${batch.wastageSource.batch.id}`} className="underline-offset-4 hover:underline">
                  {batch.wastageSource.label}
                  <ArrowUpRight aria-hidden className="ml-1 inline size-3.5 align-[-2px] text-muted-foreground" />
                </Link>
              ) : (
                (batch.wastageSource?.label ?? lot.fabric.name)
              )}
            </InfoCard>
          ) : null}
          <InfoCard icon={Layers} label="Fabric" hint={<span className="font-mono">{lot.fabric.code}</span>}>
            <Link
              href={`/fabric/${lot.fabric.id}`}
              className="underline-offset-4 hover:underline"
            >
              {lot.fabric.name}
              <ArrowUpRight aria-hidden className="ml-1 inline size-3.5 align-[-2px] text-muted-foreground" />
            </Link>
          </InfoCard>
          <InfoCard icon={UserRound} label="Cutting master">
            {batch.cuttingMaster?.name}
          </InfoCard>
          <InfoCard icon={CalendarDays} label="Cutting date">
            {formatDate(batch.cuttingDate)}
          </InfoCard>
          {fromWastage ? null : (
            <InfoCard
              icon={Weight}
              label={unit === "METER" ? "Pala length" : "Pala weight"}
              hint={[
                marker.weightSource === "MEASURED" ? "Measured" : "Calculated",
                marker.palaAltValue ? `also ${kgText(marker.palaAltValue, unit === "METER" ? "KG" : "METER")}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              {kg(marker.activePalaKg)}
            </InfoCard>
          )}
          {marker.widthM ? (
            <InfoCard icon={MoveHorizontal} label="Panaha">
              {lengthText(marker.widthM, marker.widthUnit)}
            </InfoCard>
          ) : null}
          {marker.lengthM ? (
            <InfoCard icon={Ruler} label="Layer length">
              {lengthText(marker.lengthM, marker.lengthUnit)}
            </InfoCard>
          ) : null}
          {batch.notes ? (
            <InfoCard icon={NotebookPen} label="Notes" wide>
              <span className="font-normal whitespace-pre-line">{batch.notes}</span>
            </InfoCard>
          ) : null}
        </InfoCards>
      </Panel>

      {posted && !fromWastage ? (
        <Panel
          id="cutting-reconciliation"
          title="Material reconciliation"
          description="Every gram issued is accounted for: back in the store, wasted, or cut into pieces."
        >
          <Equation
            terms={[
              { label: "Issued", value: kg(posted.issuedKg) },
              { op: "−", label: "Returned to store", value: kg(posted.returnedKg) },
              { op: "−", label: "Wastage", value: kg(posted.wastageKg) },
            ]}
            result={{ label: "Cut into pieces", value: kg(posted.consumedKg), hint: `${posted.pala} Pala` }}
          />
          {costs ? (
            <p className="text-[13px]">
              Fabric cost <span className="font-semibold tabular-nums">{moneyText(costs.fabricCost)}</span>
              <span className="text-muted-foreground">
                {" · "}
                {costs.provisional
                  ? "Provisional: a fabric bill is pending; re-costed when it is added"
                  : costs.earningAmount
                    ? `Cutting labour ${moneyText(costs.earningAmount)}`
                    : "No per-job labour"}
              </span>
            </p>
          ) : null}
        </Panel>
      ) : null}

      {batch.outputs.length > 0 ? <PiecesPanel batch={batch} /> : null}
      {fromWastage ? null : <ThaanPanel batch={batch} />}
    </DetailPage>
  );
}

/** Pieces cut per colour (rows) and size (columns), with what is still waiting for stitching. */
function PiecesPanel({ batch }: { batch: Batch }) {
  const sizes = [...new Set(batch.outputs.map((output) => output.sizeLabel))];
  const colours = [...new Set(batch.outputs.map((output) => output.colourName))];
  const count = (colour: string | null, size: string | null, key: "accepted" | "available") =>
    batch.outputs
      .filter(
        (output) => (colour === null || output.colourName === colour) && (size === null || output.sizeLabel === size),
      )
      .reduce((sum, output) => sum + output[key], 0);

  return (
    <Panel id="cutting-pieces" title="Cut pieces by colour and size">
      <PanelTable>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Colour</TableHead>
              {/* Takes the spare width, so the figures stay together on a wide screen. */}
              <TableHead aria-hidden className="w-full" />
              {sizes.map((size) => (
                <TableHead key={size} className="min-w-14 text-right">
                  {size}
                </TableHead>
              ))}
              <TableHead className="min-w-16 text-right">Total</TableHead>
              <TableHead className="text-right whitespace-nowrap">For stitching</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {colours.map((colour) => (
              <TableRow key={colour}>
                <TableCell className="font-medium whitespace-nowrap">{colour}</TableCell>
                <TableCell aria-hidden />
                {sizes.map((size) => (
                  <TableCell key={size} className="text-right tabular-nums">
                    {count(colour, size, "accepted")}
                  </TableCell>
                ))}
                <TableCell className="text-right font-semibold tabular-nums">
                  {count(colour, null, "accepted")}
                </TableCell>
                <TableCell className="text-right tabular-nums">{count(colour, null, "available")}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          {colours.length > 1 ? (
            <TableFooter>
              <TableRow>
                <TableCell className="font-semibold">Total</TableCell>
                <TableCell aria-hidden />
                {sizes.map((size) => (
                  <TableCell key={size} className="text-right font-semibold tabular-nums">
                    {count(null, size, "accepted")}
                  </TableCell>
                ))}
                <TableCell className="text-right font-semibold tabular-nums">{count(null, null, "accepted")}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {count(null, null, "available")}
                </TableCell>
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </PanelTable>
    </Panel>
  );
}

/** Each roll (Thaan) issued to this cutting: what came back, how many Pala it gave, and its wastage. */
function ThaanPanel({ batch }: { batch: Batch }) {
  const unit = batch.lot.fabric.unit;
  const layered = batch.marker.repetitionsPerLayer > 1;
  const rolls = batch.colours.flatMap((colour) => colour.rolls.map((roll) => ({ colour: colour.name, roll })));

  return (
    <Panel
      id="cutting-thaan"
      title="Thaan"
      description={`${rolls.length} ${rolls.length === 1 ? "roll" : "rolls"} issued from the store for this cutting.`}
    >
      <PanelTable>
        <Table className="min-w-[44rem]">
          <TableHeader>
            <TableRow>
              <TableHead>Colour</TableHead>
              <TableHead>Thaan</TableHead>
              <TableHead className="text-right">Issued</TableHead>
              <TableHead className="text-right">Returned</TableHead>
              <TableHead className="text-right">Est. Pala</TableHead>
              <TableHead className="text-right">{layered ? "Layers / Pala" : "Pala"}</TableHead>
              <TableHead className="text-right">Consumed</TableHead>
              <TableHead className="text-right">Wastage</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rolls.map(({ colour, roll }) => (
              <TableRow key={roll.id}>
                <TableCell className="font-medium">{colour}</TableCell>
                <TableCell className="font-mono text-xs">{roll.thaan}</TableCell>
                <TableCell className="text-right tabular-nums">{kgText(roll.issuedKg, unit)}</TableCell>
                <TableCell className="text-right tabular-nums">{kgText(roll.returnedKg, unit)}</TableCell>
                <TableCell className="text-right tabular-nums">{roll.estimatedPala ?? "—"}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {layered ? `${roll.confirmedLayers ?? "—"} / ` : ""}
                  {roll.confirmedPala ?? "—"}
                  {roll.note ? <span className="block text-xs text-muted-foreground">{roll.note}</span> : null}
                </TableCell>
                <TableCell className="text-right tabular-nums">{kgText(roll.consumedKg, unit)}</TableCell>
                <TableCell className="text-right tabular-nums">{kgText(roll.wastageKg, unit)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </PanelTable>
    </Panel>
  );
}
