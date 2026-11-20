import { expect, test, type Page } from "@playwright/test";

import { navigation } from "../config/navigation";
import { login } from "./helpers";

// The management pages as their users meet them: a lot's cost sheet, the reports, the
// settings tabs, and a correction that has to wait for the owner's approval. Serial:
// the approval test reverses the packing the first test posted.
test.describe.configure({ mode: "serial" });

const today = new Date().toISOString().slice(0, 10);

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

  // 1 · Costing: the lot's sheet, a manual cost added and then taken off with a reason.
  await page.goto("/costing");
  await page.getByRole("searchbox", { name: "Search lots" }).fill("MG-1");
  await page.getByRole("navigation", { name: "Lots" }).getByRole("button", { name: /MG-1/ }).click();
  await expect(page.getByRole("heading", { name: "MG-1" })).toBeVisible();
  await expect(page.getByText("Provisional: changes as work and costs post")).toBeVisible();

  const totalTile = page.getByText("Total cost", { exact: true }).locator("xpath=../..");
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
  await expect(totalTile).not.toHaveText(totalBefore);
  await zips.getByRole("button", { name: "Remove" }).click();
  await zips.getByLabel("Why remove it?").fill("Charged to another lot");
  await zips.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Accessories of Rs 300.00 removed.")).toBeVisible();
  await expect(totalTile).toHaveText(totalBefore);

  // 2 · Reports: catalog → lot-wise production for this lot → CSV.
  await page.goto("/reports");
  await page.getByRole("button", { name: /Lot-wise production/ }).click();
  await expect(page.getByRole("heading", { name: "Lot-wise production" })).toBeVisible();
  await page.getByRole("combobox", { name: "Lot" }).click();
  await page.getByRole("option", { name: /MG-1/ }).click();

  const lotRow = page.getByRole("row", { name: /MG-1/ });

  await expect(lotRow).toContainText("84");
  await expect(lotRow).toContainText("81");
  await expect(lotRow).toContainText("51");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);

  expect(download.suggestedFilename()).toMatch(/lot-production.*\.csv$/);
  await page.getByRole("button", { name: "All reports" }).click();
  await expect(page.getByRole("button", { name: /Approvals history/ })).toBeVisible();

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

test("a reversal waits for approval, and the owner's approval makes it", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, "owner@garment.test");
  await page.goto("/settings?tab=approvals");
  await page.getByRole("switch", { name: /Reversals need approval/ }).click();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();

  try {
    // The admin asks: the button says so, and nothing changes yet.
    await signIn(page, "admin@garment.test");
    await page.goto("/packing?tab=entries");
    await page.getByRole("row", { name: /MG-1/ }).first().click();

    const entry = page.getByRole("dialog", { name: /PK-\d{4}/ });

    await entry.getByRole("button", { name: "Reverse…" }).click();
    await expect(entry.getByText(/Needs approval/)).toBeVisible();
    await entry.getByLabel("Why reverse?").fill("Packed into the wrong cartons");
    await entry.getByRole("button", { name: "Request reversal" }).click();
    await expect(page.getByText(/Sent for approval/)).toBeVisible();
    await page.goto("/packing");
    await expect(page.getByRole("row", { name: /MG-1/ })).toContainText("51");

    await page.goto("/approvals");
    await page.getByRole("row", { name: /Reverse packing/ }).click();
    await expect(page.getByRole("button", { name: "Cancel request" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve and apply" })).toHaveCount(0);

    // The owner sees it waiting and approves it: the pieces go back to packing.
    await signIn(page, "owner@garment.test");
    await expect(page.getByRole("button", { name: /need attention/ })).toBeVisible();
    await page.goto("/approvals");
    await expect(page.getByRole("tab", { name: /Pending/ })).toContainText("1");
    await page.getByRole("row", { name: /Reverse packing/ }).click();
    await page.getByRole("button", { name: "Approve and apply" }).click();
    await expect(page.getByText(/Approved: .*The correction is done\./)).toBeVisible();
    await page.getByRole("tab", { name: "Approved" }).click();
    await expect(page.getByRole("row", { name: /Reverse packing/ })).toContainText("by Olivia Owner");
    await page.goto("/packing");
    await expect(page.getByRole("row", { name: /MG-1/ })).toContainText("81");
  } finally {
    await signIn(page, "owner@garment.test");
    await api(
      page,
      "/api/v1/settings",
      {
        companyName: "MD Fashion Center",
        address: null,
        phone: null,
        defaultReorderLevel: null,
        lotNumberPattern: "LOT-{seq}",
        approveAdjustments: false,
        approveReversals: false,
      },
      "PUT",
    );
  }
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
