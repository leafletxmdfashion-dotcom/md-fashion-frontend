import { expect, test, type Locator, type Page } from "@playwright/test";

import { addDays, formatDay } from "../lib/calendar";
import { login } from "./helpers";

// Runs last (file name): an owner's whole season round, the way they would click through it.
// 00-seasons leaves "Boundary 2082" open from today with work in it; this ends it ahead of time,
// starts a season in the future, ends that one too, reopens it, and checks summaries and the
// dashboard layout along the way.

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
const ad = (iso: string) => formatDay(iso, "AD");

async function apiJson<T>(page: Page, url: string): Promise<T> {
  return page.evaluate(async (path) => ((await (await fetch(path)).json()) as { data: unknown }).data, url) as Promise<T>;
}

async function apiSend(page: Page, method: string, url: string, body: unknown) {
  return page.evaluate(
    async ({ method, url, body }) => {
      const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;

      return (await fetch(url, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(body) }))
        .status;
    },
    { method, url, body },
  );
}

/** No hole at the end of a grid: its last card reaches the grid's right edge. */
async function expectRowsFilled(grid: Locator) {
  const box = (await grid.boundingBox())!;
  const cards = grid.locator(":scope > *");
  const last = (await cards.last().boundingBox())!;

  expect(Math.abs(last.x + last.width - (box.x + box.width))).toBeLessThan(2);
}

test("an owner ends seasons early or in the future, reopens one, and reads accurate summaries", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  // ── Dashboard: the chart sits beside the live queues; the card grid has no holes. ──
  const flow = page.getByRole("region", { name: "Production flow" });
  const queues = page.getByRole("region", { name: "Where pieces are now" });

  await expect(flow).toBeVisible();
  await expect(queues).toBeVisible();

  const flowBox = (await flow.boundingBox())!;
  const queuesBox = (await queues.boundingBox())!;

  expect(Math.abs(flowBox.y - queuesBox.y)).toBeLessThan(2);
  expect(Math.abs(flowBox.height - queuesBox.height)).toBeLessThan(2);
  await expectRowsFilled(page.getByRole("region", { name: "Needs attention" }).locator("xpath=../.."));

  // ── The open season's summary: overview, highlights, and the numbers the API gives. ──
  const { current } = await apiJson<{ current: { id: string; name: string } }>(page, "/api/v1/seasons");
  const live = await apiJson<{
    figures: { fabric: { unit: "KG" | "METER"; left: number }[]; godownLeft: number; stitched: number };
    lots: unknown[];
  }>(page, `/api/v1/seasons/${current.id}/summary`);
  // Fabric in store, unit by unit: kg and metres are never added together.
  const inStore =
    live.figures.fabric
      .filter((line) => line.left !== 0)
      .map((line) => `${line.left.toLocaleString("en-IN", { maximumFractionDigits: 3 })} ${line.unit === "KG" ? "kg" : "m"}`)
      .join(" · ") || "0";

  await page.goto(`/seasons/${current.id}`);
  await expect(page.getByRole("heading", { name: current.name, level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Highlights" })).toBeVisible();

  const standing = page.getByRole("region", { name: "Standing today" });

  // Each tile: label, value (one fabric unit per line), hint.
  const fabricTile = standing.getByRole("link", { name: /Fabric in store/ });

  for (const part of inStore.split(" · ")) await expect(fabricTile).toContainText(part);
  await expect(standing.getByRole("link", { name: /Pieces in the godown/ })).toContainText(
    live.figures.godownLeft.toLocaleString("en-IN"),
  );
  // A tile opens the tab with its detail: the godown tile → Packing & godown.
  await standing.getByRole("link", { name: /Pieces in the godown/ }).click();
  await expect(page).toHaveURL(/area=packing/);
  await expect(page.getByRole("tab", { name: "Packing & godown", selected: true })).toBeVisible();
  // Highlights: one row per figure, with its headline number.
  await expect(page.getByRole("region", { name: "Highlights" }).getByRole("listitem").first()).toBeVisible();
  // The headline Good and the funnel's Good are the same number (rework put right counts in both).
  const good = live.figures.stitched.toLocaleString("en-IN");

  await expect(page.getByRole("link", { name: /Stitched Good/ }).first()).toContainText(good);
  await expect(page.locator("#journey-title").locator("..").locator("..")).toContainText(new RegExp(String.raw`Stitched Good\s*${good}(?:\s*[\d.]+% of cut|Packed)`));
  await expect(page.getByRole("tab", { name: `Lots · ${live.lots.length}` })).toBeVisible();

  // ── Clear what stops it ending, as the owner would: season rates for every item cut. ──
  const check = await apiJson<{ cuttingPay: { missingRates: string[] }[] }>(page, `/api/v1/seasons/${current.id}/close-check`);
  const missing = [...new Set(check.cuttingPay.flatMap((master) => master.missingRates))];

  // Earlier specs leave some stitching and packing work without a rate: the "Set rate" dialogs' call.
  for (const [list, rate, key] of [
    ["/api/v1/stitching/issues?ratePending=1&pageSize=100", "/api/v1/stitching/issues", "issues"],
    ["/api/v1/packing/entries?ratePending=1&pageSize=100", "/api/v1/packing/entries", "entries"],
  ] as const) {
    for (const item of (await apiJson<Record<string, { id: string }[]>>(page, list))[key]!) {
      expect(await apiSend(page, "POST", `${rate}/${item.id}/rate`, { rate: 1 })).toBe(200);
    }
  }

  if (missing.length > 0) {
    await page.goto("/karigar/cutting-pay?tab=rates");
    for (const item of missing) {
      const rate = page.getByLabel(`Rate per piece for ${item}`);

      await rate.fill("2");
      await rate.press("Enter");
      await expect(page.getByText(`${item}: Rs 2.00 per piece.`)).toBeVisible();
    }
  }

  // ── End it ahead of time, five days from today. ──
  await page.goto("/seasons");
  await page.getByRole("button", { name: "End season" }).click();

  const ending = page.getByRole("dialog", { name: `End ${current.name}` });
  const endsOn = ending.getByLabel("Ends on");

  await expect(endsOn).toHaveValue(today);
  await endsOn.fill(addDays(today, 5));
  await expect(ending.getByText(/6 days · ends ahead of today/)).toBeVisible();
  // Before the day it started is refused in the form itself.
  await endsOn.fill(addDays(today, -1));
  await expect(ending.getByText(`The season starts on ${ad(today)}: end it on that day or later.`)).toBeVisible();
  await endsOn.fill(addDays(today, 5));
  // Pieces cut but not stitched yet: pay the cutting masters at the cut count.
  const payAtCut = ending.getByRole("checkbox", { name: "Pay pieces not stitched yet at the cut count" });

  if (await payAtCut.isVisible()) await payAtCut.check();
  await ending.getByRole("checkbox", { name: `I understand ${current.name} will be locked.` }).check();
  await ending.getByRole("button", { name: `End ${current.name}` }).click();
  await expect(page.getByRole("dialog", { name: `${current.name} has ended` })).toBeVisible();
  await page.keyboard.press("Escape");

  // Its summary: ended, with the chosen end, and nothing can be dated inside it any more.
  await page.goto(`/seasons/${current.id}`);
  await expect(page.getByText(`${ad(today)} – ${ad(addDays(today, 5))} · 6 days`)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Handed on to the next season" })).toBeVisible();

  // With no season open, posting is closed in the app and refused by the server, by date.
  await page.goto("/fabric/purchases");
  await expect(page.getByText("No season is open. Nothing new can be posted until the next season starts.")).toBeVisible();

  const refused = await page.evaluate(async (inwardDate) => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    const res = await fetch("/api/v1/fabrics/inwards", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({ fabricName: "Lifecycle Rib", unit: "KG", inwardDate, quantity: 5, rate: 100 }),
    });

    return { status: res.status, body: (await res.json()) as { error: { message: string } } };
  }, today);

  expect(refused.status).toBe(409);
  // No season is open, so no date at all can be posted: the answer says that, not which season closed.
  expect(refused.body.error.message).toBe("No season is open. Start the next season on the Seasons page first.");

  // ── A season that starts in the future. ──
  const future = addDays(today, 10);

  await page.goto("/seasons");
  await page.getByRole("button", { name: "Start season" }).first().click();

  const starting = page.getByRole("dialog", { name: "Start season" });

  await starting.getByLabel("Season name").fill("Summer 2088");
  await starting.getByLabel("Starts on").fill(future);
  await starting.getByRole("button", { name: "Start season" }).click();
  await expect(page.getByText("Summer 2088 has started.")).toBeVisible();
  await expect(page.getByText(`Starts ${ad(future)} · not running yet`)).toBeVisible();

  const summer = (await apiJson<{ current: { id: string } }>(page, "/api/v1/seasons")).current;

  await page.goto(`/seasons/${summer.id}`);
  await expect(page.getByText("This season has not started yet")).toBeVisible();

  // Ending it: the end day offered is its start day, so it just works.
  await page.goto("/seasons");
  await page.getByRole("button", { name: "End season" }).click();

  const endFuture = page.getByRole("dialog", { name: "End Summer 2088" });

  await expect(endFuture.getByLabel("Ends on")).toHaveValue(future);
  await expect(endFuture.getByText(/1 day · ends ahead of today/)).toBeVisible();
  await endFuture.getByRole("checkbox", { name: "I understand Summer 2088 will be locked." }).check();
  await endFuture.getByRole("button", { name: "End Summer 2088" }).click();
  await expect(page.getByRole("dialog", { name: "Summer 2088 has ended" })).toBeVisible();
  await page.keyboard.press("Escape");

  // ── Reopen it (Owner), and it is the open season again. ──
  await page.goto("/seasons");
  await page.getByRole("button", { name: "Reopen Summer 2088" }).click();

  const reopen = page.getByRole("dialog", { name: "Reopen Summer 2088?" });

  await reopen.getByLabel("Reason").fill("Ended by mistake");
  await reopen.getByRole("button", { name: "Reopen season" }).click();
  await expect(page.getByText("Summer 2088 is open again.")).toBeVisible();
  await expect(page.getByText(`Starts ${ad(future)} · not running yet`)).toBeVisible();

  // ── A past season's dashboard: its closing balances sit beside the chart, no empty column. ──
  await page.goto(`/dashboard?season=${encodeURIComponent(current.name.toLowerCase().replace(/\s+/g, "-"))}`);
  await expect(page.getByText(/Showing this season’s activity and closing balances/)).toBeVisible();

  const pastFlow = page.getByRole("region", { name: "Production flow" });
  const money = page.getByRole("region", { name: "Money and fabric" });

  await expect(money).toBeVisible();
  expect(Math.abs((await pastFlow.boundingBox())!.y - (await money.boundingBox())!.y)).toBeLessThan(2);
});
