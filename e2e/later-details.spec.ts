import { expect, test, type Page } from "@playwright/test";

import { login } from "./helpers";

// Details that arrive after the work: fabric received before its bill, and a stitching
// issue handed out before its rate was agreed. Both are completed later from their screens.

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());

async function signIn(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await login(page, email);
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function api<T>(page: Page, url: string, body: object) {
  return page.evaluate(
    async ({ url, body }) => {
      const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data
        .csrfToken;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(body),
      });

      if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);

      return ((await res.json()) as { data: unknown }).data;
    },
    { url, body },
  ) as Promise<T>;
}

test("fabric received before its bill is billed later from the purchase", async ({ page }) => {
  await signIn(page, "owner@garment.test");
  await page.goto("/fabric/purchases");
  await page.getByRole("button", { name: "Add purchase" }).first().click();

  const purchase = page.getByRole("dialog", { name: "Add purchase" });

  await purchase.getByLabel("Fabric name").fill("Later Lycra");
  await purchase.getByLabel("Quantity").fill("40");
  await purchase.getByRole("button", { name: "Add purchase" }).click();
  await expect(purchase.getByText("Enter the rate, or turn on Bill not received yet.")).toBeVisible();
  await purchase.getByRole("switch", { name: /Bill not received yet/ }).click();
  await purchase.getByRole("button", { name: "Add purchase" }).click();
  await expect(page.getByText(/40 kg of Later Lycra .*Add the bill when it comes\./)).toBeVisible();

  const row = page.getByRole("row", { name: /Later Lycra/ });

  await expect(row).toContainText(/waiting for bill|bill pending/i);
  await row.click();
  await page.getByRole("button", { name: "Add bill" }).click();

  const bill = page.getByRole("dialog", { name: /Add bill/ });

  await bill.getByLabel("Rate on the bill").fill("380");
  await bill.getByRole("button", { name: "Save bill" }).click();
  await expect(page.getByText(/billed at Rs 380\.00\/kg/)).toBeVisible();
  // The purchase page shows the amount at once, and so does the register.
  await expect(page.getByRole("main")).toContainText("Rs 15,200.00");
  await page.goto("/fabric/purchases");
  await expect(page.getByRole("row", { name: /Later Lycra/ })).toContainText("Rs 15,200.00");
});

test("a stitching issue handed out without a rate gets one later", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, "owner@garment.test");

  const fabric = (
    await api<{ inward: { fabric: { id: string } } }>(page, "/api/v1/fabrics/inwards", {
      fabricName: "Later Jersey",
      unit: "KG",
      inwardDate: today,
      quantity: 60,
      rate: 400,
    })
  ).inward.fabric.id;
  const person = async (name: string, category: string) =>
    (
      await api<{ karigar: { id: string } }>(page, "/api/v1/karigars", {
        name,
        category,
        payMode: "PER_PIECE",
        payRate: 0,
      })
    ).karigar.id;
  const master = await person("Later Cutter", "CUTTING_MASTER");
  const tailor = await person("Later Tailor", "KARIGAR");
  const lot = await api<{ lot: { id: string }; batch: { id: string } }>(page, "/api/v1/production-lots", {
    lotNumber: "LT-1",
    article: { name: "Later Tee" },
    fabricId: fabric,
    productionDate: today,
    targetQuantity: null,
    cutting: {
      cuttingMasterId: master,
      cuttingDate: today,
      marker: { measuredPalaKg: "2", weightSource: "MEASURED", repetitionsPerLayer: 1 },
      sizes: [{ label: "M", piecesPerPala: 2 }],
      colours: [{ name: "Grey", rolls: [{ issuedKg: "20" }] }],
    },
  });

  await api(page, `/api/v1/cutting-batches/${lot.batch.id}/finalize`, {});

  // Issued to one karigar with no rate: the list flags it and the issue asks for one.
  await api(page, "/api/v1/stitching/issues", {
    lotId: lot.lot.id,
    operation: "Full stitching",
    rate: null,
    issueDate: today,
    teams: [{ karigarId: tailor, lines: [{ sizeLabel: "M", quantity: 20 }] }],
  });
  await page.goto("/stitching");
  await page.getByRole("radio", { name: "Rate pending" }).click();

  const row = page.getByRole("row", { name: /LT-1/ });

  await expect(row).toContainText("rate pending");
  // The rate is set where everything else about the issue is corrected: Edit, from the row's menu.
  await row.getByRole("button", { name: "Row actions" }).click();
  await page.getByRole("menuitem", { name: "Edit issue and set rate" }).click();

  const edit = page.getByRole("dialog", { name: /^Edit SI-\d{4}$/ });

  await edit.getByLabel("Rate per piece").fill("12");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/SI-\d{4} updated\./)).toBeVisible();
  // Priced now: it leaves the Rate pending view.
  await expect(page.getByRole("row", { name: /LT-1/ })).toHaveCount(0);
  await page.getByRole("radio", { name: "All", exact: true }).click();
  await expect(page.getByRole("row", { name: /LT-1/ })).toContainText("Rs 12.00/pc");
});
