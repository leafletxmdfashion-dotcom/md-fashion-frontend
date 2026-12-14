"use client";

import {
  ArrowUpRight,
  Boxes,
  CalendarDays,
  Calculator,
  Layers,
  Loader2,
  MoveHorizontal,
  NotebookPen,
  Ruler,
  Shirt,
  Undo2,
  UserRound,
  Weight,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { ActivityPanel, DetailBanner, DetailPage } from "@/components/detail/detail-page";
import { PanelTable } from "@/components/detail/panel-table";
import { DetailList, DetailRow, InfoCard, InfoCards } from "@/components/detail-list";
import { Field } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { ActionMenu } from "@/components/row-menu";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate } from "@/features/fabric/lib/format";
import { Equation, Panel, Pill } from "@/features/seasons/season-ui";
import { useSingleSubmit } from "@/hooks/use-single-submit";
import { ApiError } from "@/lib/api-client";
import { formatDateTime } from "@/lib/dates";

import { useReverseBatch } from "../hooks/use-production";
import { BATCH_STATUS, cutNumber, kgText, lengthText, LOT_STATUS, moneyText } from "../lib/format";
import type { Batch } from "../types/production.types";

const BACK = { href: "/cutting", label: "Back to cutting" };

function ReverseForm({ batch, onDone }: { batch: Batch; onDone: () => void }) {
  const reverse = useReverseBatch();
  const [reason, setReason] = useState("");
  const error = reverse.error instanceof ApiError ? reverse.error : null;

  const single = useSingleSubmit();
  const submit = () =>
    single((release) =>
      reverse.mutate(
        { id: batch.id, reason: reason.trim() },
        {
          onSuccess: () => {
            toast.success(`${cutNumber(batch.number)} reversed. Fabric is back in the store.`);
            onDone();
          },
          onSettled: release,
        },
      ),
    );

  return (
    <div className="grid gap-3 rounded-xl border border-destructive/30 bg-card p-4 shadow-xs sm:p-5">
      <p className="text-[13px]">
        Reversing keeps this batch on record and posts linked reversals: consumed and wasted fabric go back to the store
        with everything still in cutting, fabric cost and the cutting master&apos;s earning are reversed, and its cut
        pieces are withdrawn. It is blocked if any piece has gone on to stitching.
      </p>
      {error && error.code !== "VALIDATION_ERROR" ? <FormAlert>{error.message}</FormAlert> : null}
      <Field
        id="reverse-reason"
        label="Reason"
        error={error?.code === "VALIDATION_ERROR" ? error.details?.reason?.[0] : undefined}
      >
        <Textarea
          id="reverse-reason"
          rows={2}
          autoFocus
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Wrong Pala weight was used"
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onDone}>
          Keep batch
        </Button>
        <Button
          variant="destructive"
          size="sm"
          disabled={reason.trim().length < 3 || reverse.isPending}
          onClick={submit}
        >
          {reverse.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Reverse cutting
        </Button>
      </div>
    </div>
  );
}

/**
 * A cutting that can no longer be edited (finalized or reversed), or one the user may only view:
 * its key figures, what was cut and from which rolls, the fabric reconciliation, who did what.
 */
export function BatchView({ batch }: { batch: Batch }) {
  const { data: user } = useCurrentUser();
  const [reversing, setReversing] = useState(false);
  const canReverse = hasPermission(user, "cutting.reverse") && batch.status === "FINALIZED";
  const canCost = hasPermission(user, "costing.view");
  const number = cutNumber(batch.number);
  const { lot, posted, costs, marker } = batch;
  const unit = lot.fabric.unit;
  const kg = (value: string | null | undefined) => kgText(value, unit);
  const forStitching = batch.outputs.reduce((sum, output) => sum + output.available, 0);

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
          {canReverse && !reversing ? (
            <Button variant="outline" onClick={() => setReversing(true)}>
              <Undo2 aria-hidden />
              Reverse cutting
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
        reversing ? (
          <ReverseForm batch={batch} onDone={() => setReversing(false)} />
        ) : batch.reversal ? (
          <DetailBanner tone="danger" icon={Undo2} title="This cutting was reversed">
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

      {posted ? (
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
      <ThaanPanel batch={batch} />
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
        <Table className="min-w-[28rem]">
          <TableHeader>
            <TableRow>
              <TableHead>Colour</TableHead>
              {sizes.map((size) => (
                <TableHead key={size} className="text-right">
                  {size}
                </TableHead>
              ))}
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">For stitching</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {colours.map((colour) => (
              <TableRow key={colour}>
                <TableCell className="font-medium">{colour}</TableCell>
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
