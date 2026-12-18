import { expect, test, type Page } from "@playwright/test";

import { navigation } from "../config/navigation";
import { login } from "./helpers";

// The management pages as their users meet them: a lot's cost sheet, the reports, the
// settings tabs, and a correction an admin makes straight away. Serial: the correction
// test reverses the packing the first test posted.
test.describe.configure({ mode: "serial" });

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());

async function signIn(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await login(page, email);
  await expect(page).toHaveURL(/\/dashboard$/);
}

/** Sends JSON through the app's own session (CSRF included); throws on any error status. */
async function api<T = Record<string, { id: string }>>(page: Page, url: string, body: object, method = "POST") {
  return page.evaluate(
    async ({ url, body, method }) => {
      const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data
        .csrfToken;
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(body),
      });

      if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);

      return ((await res.json()) as { data: unknown }).data;
    },
    { url, body, method },
  ) as Promise<T>;
}

type Ids = Record<string, { id: string }>;

test("an owner reads a lot's cost sheet, adds a cost, runs reports and sets lot numbering", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, "owner@garment.test");

  // A lot cut (84), stitched (81 Good) and partly packed (30), posted the way the screens post it.
  const fabric = (
    await api<{ inward: { fabric: { id: string } } }>(page, "/api/v1/fabrics/inwards", {
      fabricName: "Mgmt Jersey",
      unit: "KG",
      inwardDate: today,
      quantity: 100,
      rate: 500,
    })
  ).inward.fabric.id;

  const person = async (name: string, category: string) =>
    (await api<Ids>(page, "/api/v1/karigars", { name, category, payMode: "PER_PIECE", payRate: 0 })).karigar!.id;
  const master = await person("Mgmt Cutter", "CUTTING_MASTER");
  const ram = await person("Mgmt Ram", "KARIGAR");
  const packer = await person("Mgmt Packer", "PACKING_STAFF");

  const created = await api<{ lot: { id: string }; batch: { id: string } }>(page, "/api/v1/production-lots", {
    lotNumber: "MG-1",
    article: { name: "Mgmt Polo" },
    fabricId: fabric,
    productionDate: today,
    targetQuantity: null,
    cutting: {
      cuttingMasterId: master,
      cuttingDate: today,
      marker: { measuredPalaKg: "2.130", weightSource: "MEASURED", repetitionsPerLayer: 1 },
      sizes: [
        { label: "S", piecesPerPala: 1 },
        { label: "M", piecesPerPala: 2 },
        { label: "L", piecesPerPala: 1 },
      ],
      colours: [
        { name: "Black", rolls: [{ issuedKg: "30.5" }] },
        { name: "Blue", rolls: [{ issuedKg: "15" }] },
      ],
    },
  });
  const lotId = created.lot.id;

  await api(page, `/api/v1/cutting-batches/${created.batch.id}/finalize`, {});

  const team = (await api<Ids>(page, "/api/v1/teams", { name: "Mgmt Jogadi", members: [{ karigarId: ram }] })).team!
    .id;
  const issue = (
    await api<{ issues: { id: string; lines: { id: string; sizeLabel: string }[] }[] }>(
      page,
      "/api/v1/stitching/issues",
      {
        lotId,
        operation: "Full stitching",
        rate: 10,
        issueDate: today,
        teams: [
          {
            teamId: team,
            lines: [
              { sizeLabel: "S", quantity: 21 },
              { sizeLabel: "M", quantity: 42 },
              { sizeLabel: "L", quantity: 21 },
            ],
          },
        ],
      },
    )
  ).issues[0]!;
  const line = (size: string) => issue.lines.find((item) => item.sizeLabel === size)!.id;

  await api(page, `/api/v1/stitching/issues/${issue.id}/receipts`, {
    receiptDate: today,
    lines: [
      { issueLineId: line("S"), good: 20, rework: 0, reject: 1, rejectReason: "Hole or tear" },
      { issueLineId: line("M"), good: 40, rework: 2, reject: 0 },
      { issueLineId: line("L"), good: 21, rework: 0, reject: 0 },
    ],
  });
  await api(page, "/api/v1/packing/entries", {
    lotId,
    packerId: packer,
    rate: 2,
    packDate: today,
    lines: [{ sizeLabel: "M", quantity: 30 }],
  });

  // The cutting master is paid by the season: the item's season rate sets the lot's cutting cost.
  await page.evaluate(async () => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    const season = ((await (await fetch("/api/v1/seasons")).json()) as { data: { current: { id: string } } }).data
      .current;
    const { rates } = (
      (await (await fetch(`/api/v1/seasons/${season.id}/rates`)).json()) as {
        data: { rates: { articleId: string; rate: string | null }[] };
      }
    ).data;

    for (const rate of rates.filter((item) => item.rate === null)) {
      const res = await fetch(`/api/v1/seasons/${season.id}/rates`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ articleId: rate.articleId, rate: 2 }),
      });

      if (!res.ok) throw new Error(`rate: ${res.status} ${await res.text()}`);
    }
  });

  const emptyLot = (await api<{ entries: { lot: { id: string } }[] }>(page, "/api/v1/wastage/entries", {
    entryDate: today,
    operation: "Full stitching",
    karigarId: ram,
    items: [{ article: { name: "Empty cost item", code: null }, rate: null, sizes: [{ sizeLabel: "M", quantity: 4 }] }],
  })).entries[0]!.lot.id;
  await page.goto(`/costing/${emptyLot}`);
  await expect(page.getByRole("heading", { name: "Not ready to complete yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open stitching" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Open packing" }).last()).toBeVisible();
  await expect(page.getByText("No costs recorded yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add first cost" })).toBeVisible();
  await expect(page.getByLabel("Pieces").getByText("Made", { exact: true })).toBeVisible();

  // The master's season sheet, as on the factory's own: C and S pieces per item, rate, amount.
  await page.goto("/karigar/cutting-pay");
  // Masters on the left (a list that stays in view), the chosen one's statement on the right.
  await page.getByRole("list", { name: "Cutting masters" }).getByRole("button", { name: /Mgmt Cutter/ }).click();
  await expect(page).toHaveURL(/master=/);
  await expect(page.getByRole("region", { name: /Mgmt Cutter/ })).toBeVisible();

  const sheet = page.getByRole("region", { name: "Pieces and pay by item" });

  await expect(sheet.getByRole("columnheader", { name: "Cut (C)" })).toBeVisible();
  await expect(sheet.getByRole("row", { name: /MG-1/ })).toContainText("84");
  await expect(sheet.getByRole("row", { name: /MG-1/ })).toContainText("Rs 2.00");
  await expect(page.getByRole("region", { name: "Money given or taken this season" })).toBeVisible();
  // Nothing on the sheet disagrees with itself.
  await expect(page.getByText("do not add up")).toHaveCount(0);

  // 1 · Costing: the overview, the lot's sheet, a manual cost added and taken off, then completed and reopened.
  await page.goto("/costing");
  await expect(page.getByRole("heading", { name: "Cost by month" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Where the money goes" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search lots" }).fill("MG-1");
  await expect(page.getByText("Search: MG-1")).toBeVisible();

  const listRow = page.getByRole("row", { name: /MG-1/ });

  await expect(listRow).toContainText("Provisional");
  await listRow.click();
  await expect(page).toHaveURL(new RegExp(`/costing/${lotId}$`));
  await expect(page.getByRole("heading", { name: "MG-1", level: 1 })).toBeVisible();
  await expect(page.getByText("Provisional until completed")).toBeVisible();
  // 2 pieces are still in rework: completing is refused, and the sheet says why.
  await expect(page.getByRole("heading", { name: "Not ready to complete yet" })).toBeVisible();
  await expect(page.getByText("2 pieces still in rework: fix or fail them first.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Complete lot" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Open rework" })).toHaveAttribute("href", "/rework");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Not ready to complete yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open rework" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });

  // Next keeps the list page mounted (hidden) after navigating: only look at what is on screen.
  const totalTile = page.getByText("Total cost", { exact: true }).filter({ visible: true }).locator("xpath=..").locator("span").nth(1);
  const totalBefore = (await totalTile.textContent())!;

  await page.getByRole("button", { name: "Add cost" }).click();

  const add = page.getByRole("dialog", { name: /Add cost/ });

  await add.getByRole("button", { name: "Add cost" }).click();
  await expect(add.getByText("Enter an amount above zero, up to 2 decimals.")).toBeVisible();
  await add.getByLabel("Amount").fill("300");
  await add.getByLabel("What for").fill("Zips for MG-1");
  await add.getByRole("button", { name: "Add cost" }).click();
  await expect(page.getByText("Accessories of Rs 300.00 added to MG-1.")).toBeVisible();

  const zips = page.getByRole("row", { name: /Zips for MG-1/ });

  await expect(zips).toContainText("Rs 300.00");
  await page.getByLabel("Cost category").selectOption("ACCESSORIES");
  await expect(zips).toBeVisible();
  await page.getByLabel("Cost category").selectOption("FABRIC");
  await expect(zips).toHaveCount(0);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(zips).toBeVisible();
  await page.getByRole("searchbox", { name: "Search cost lines" }).fill("not a real cost");
  await expect(page.getByText("No costs match these filters")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(zips).toBeVisible();
  await expect(totalTile).not.toHaveText(totalBefore);
  await zips.getByRole("button", { name: "Remove" }).click();
  await zips.getByLabel("Why remove it?").fill("Charged to another lot");
  await zips.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Accessories of Rs 300.00 removed.")).toBeVisible();
  await expect(totalTile).toHaveText(totalBefore);

  // The rework is settled: the lot can be completed, with the unpacked Good pieces noted.
  await page.evaluate(async (date) => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    const rework = (
      (await (await fetch("/api/v1/stitching/rework?search=MG-1")).json()) as { data: { items: { id: string }[] } }
    ).data.items[0]!;
    const res = await fetch(`/api/v1/stitching/rework/${rework.id}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({ resolvedOn: date, recovered: 2, failed: 0 }),
    });

    if (!res.ok) throw new Error(`rework: ${res.status} ${await res.text()}`);
  }, today);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ready to complete" })).toBeVisible();
  await expect(page.getByText("53 pieces Good but not packed will not count in the cost per piece.")).toBeVisible();
  await page.getByRole("button", { name: "Complete lot" }).first().click();

  const confirm = page.getByRole("dialog", { name: "Complete MG-1?" });

  await confirm.getByRole("button", { name: "Complete MG-1" }).click();
  await expect(page.getByText(/MG-1 completed\. Its cost per piece is final/)).toBeVisible();
  await expect(page.getByText("Completed: the cost is final.")).toBeVisible();
  await expect(page.getByText("Final: the lot is completed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add cost" })).toHaveCount(0);

  // The list shows it under Completed, with a final cost per piece.
  await page.getByRole("link", { name: "Back to all lots" }).click();
  await page.getByRole("tab", { name: /Completed/ }).click();
  await expect(page).toHaveURL(/status=COMPLETED/);
  await expect(page.getByRole("row", { name: /MG-1/ })).toContainText("Final");

  // Reopened (with a reason) so the correction test below can still change its packing.
  await page.getByRole("row", { name: /MG-1/ }).click();
  await page.getByRole("button", { name: "Reopen lot" }).click();

  const reopen = page.getByRole("dialog", { name: "Reopen MG-1?" });

  await reopen.getByLabel("Why reopen it?").fill("Packing to correct");
  await reopen.getByRole("button", { name: "Reopen" }).click();
  await expect(page.getByText("MG-1 reopened. Its cost per piece is provisional again.")).toBeVisible();
  await expect(page.getByText("Provisional until completed")).toBeVisible();

  // 2 · Reports: production area → lot-wise production for this lot → CSV.
  await page.goto("/reports");
  await page.getByRole("link", { name: /Open Production reports/ }).click();
  await page.getByRole("link", { name: "Open print and CSV options for Lot-wise production" }).click();
  await expect(page.getByRole("heading", { name: "Lot-wise production", level: 1 })).toBeVisible();
  await page.getByRole("combobox", { name: "Lot" }).click();
  await page.getByRole("option", { name: /MG-1/ }).click();

  const lotRow = page.getByRole("row", { name: /MG-1/ });

  await expect(lotRow).toContainText("84");
  // 83 Good (81 + the 2 fixed in rework), 53 still to pack.
  await expect(lotRow).toContainText("83");
  await expect(lotRow).toContainText("53");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);

  expect(download.suggestedFilename()).toMatch(/lot-production.*\.csv$/);
  await page.getByRole("button", { name: "Back to reports area" }).click();
  await expect(page.getByText(/Approvals history/)).toHaveCount(0);

  // 3 · Settings: a new lot pattern is suggested in the cutting form.
  await page.goto("/settings?tab=production");
  await page.getByLabel("Pattern").fill("MG-{seq}");
  await expect(page.getByRole("tab", { name: /Production/ }).getByLabel("unsaved changes")).toBeVisible();
  await expect(page.getByText(/^MG-\d+$/)).toBeVisible();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
  await page.goto("/cutting/new");
  await expect(page.getByRole("button", { name: /^Use MG-\d+$/ })).toBeVisible();
  await page.goto("/settings?tab=production");
  await page.getByLabel("Pattern").fill("LOT-{seq}");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
});

test("an admin's delete happens straight away: there are no approvals", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, "admin@garment.test");
  await page.goto("/packing?tab=entries");
  await page.getByRole("row", { name: /MG-1/ }).first().click();

  const entry = page.getByRole("dialog", { name: /PK-\d{4}/ });

  await entry.getByRole("button", { name: "Delete…" }).click();
  const confirm = page.getByRole("dialog", { name: /^Delete packing PK-\d{4}\?$/ });
  await confirm.getByLabel("Reason (optional)").fill("Packed into the wrong cartons");
  await confirm.getByRole("button", { name: "Delete entry" }).click();
  await expect(page.getByText(/PK-\d{4} deleted\./)).toBeVisible();
  await page.goto("/packing");
  await expect(page.getByRole("row", { name: /MG-1/ })).toContainText("83");

  // The Approvals page and its settings tab are gone.
  await page.goto("/approvals");
  await expect(page.getByRole("heading", { name: "Approvals" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Approvals" })).toHaveCount(0);
});

const ACCOUNTS = [
  "owner@garment.test",
  "admin@garment.test",
  "staff@garment.test",
  "accounts@garment.test",
  "packer@garment.test",
  "godown@garment.test",
  "karigar@garment.test",
];

for (const email of ACCOUNTS) {
  test(`${email.split("@")[0]} opens every page in their menu without an error`, async ({ page }) => {
    test.setTimeout(150_000);

    const problems: string[] = [];

    page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
    page.on("response", (response) => {
      if (response.status() >= 500) problems.push(`${response.status()} ${response.url()}`);
    });
    await signIn(page, email);

    const sidebar = page.locator("[data-sidebar=sidebar]").first();
    const hrefs = navigation.flatMap((group) => group.items).flatMap((item) => (item.href ? [item.href] : []));
    const shown: string[] = [];

    for (const href of hrefs) {
      if ((await sidebar.locator(`a[href="${href}"]`).count()) > 0) shown.push(href);
    }

    expect(shown.length).toBeGreaterThan(0);

    for (const href of shown) {
      await page.goto(href);
      await expect(page.locator("h1").first(), href).toBeVisible();
      await expect(page.getByText("You don't have access to this page"), href).toHaveCount(0);
      await expect(page.getByText(/Something went wrong/), href).toHaveCount(0);
      await page.waitForLoadState("networkidle");
    }

    expect(problems).toEqual([]);
  });
}
