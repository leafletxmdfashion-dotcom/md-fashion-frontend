import { expect, test } from "@playwright/test";

import { login } from "./helpers";

test("an owner imports a vendor bill into the godown, sees it as stock, and reverses it", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/godown?tab=imports");
  await page.getByRole("button", { name: "Import items" }).first().click();

  const form = page.getByRole("dialog", { name: "Import items" });

  await form.getByLabel("Vendor").fill("E2E Hosiery House");
  await form.getByLabel("Bill no.").fill("E2E-9");

  // Line 1: a new item, typed in the picker.
  await form.locator('[id^="import-item-"]').first().click();
  await page.getByLabel("Search items", { exact: true }).fill("E2E Football Set");
  await page.getByLabel("Search items", { exact: true }).press("Enter");
  await form.getByLabel("Size, line 1").fill("XL");
  await form.getByLabel("Pieces, line 1").fill("12");
  await form.getByLabel("Rate, line 1").fill("650");

  // Line 2 is the same item in another size; its rate differs by 25 paisa.
  await form.getByLabel("Remove line 3").click();
  await form.getByLabel("Remove line 2").click();
  await form.getByRole("button", { name: "Add line" }).click();
  await form.getByLabel("Size, line 2").fill("2XL");
  await form.getByLabel("Pieces, line 2").fill("7");
  await form.getByLabel("Rate, line 2").fill("650.25");

  // 12 × 650 + 7 × 650.25 = 12,351.75
  await expect(form).toContainText("19 pcs · Rs 12,351.75");
  await form.getByRole("button", { name: "Add to godown" }).click();

  const detail = page.getByRole("dialog", { name: /IM-\d{4} · E2E Hosiery House/ });

  await expect(detail).toContainText("E2E Football Set");
  await expect(detail).toContainText("Rs 12,351.75");
  await detail.getByRole("button", { name: "Close" }).last().click();

  // The pieces are stock like any other.
  await page.getByRole("tab", { name: "Items" }).click();
  await page.getByLabel("Search items").fill("E2E Football");

  const row = page.getByRole("row", { name: /E2E Football Set/ });

  await expect(row).toContainText("XL 12");
  await expect(row).toContainText("2XL 7");
  // Bought-only stock is worth its bill at cost.
  await expect(row).toContainText("Rs 12,351.75");

  // Reverse the bill: the stock goes back to nothing.
  await page.getByRole("tab", { name: "Imports" }).click();
  await page.getByRole("row", { name: /E2E Hosiery House/ }).click();
  await detail.getByRole("button", { name: "Reverse…" }).click();
  await detail.getByLabel("Why reverse?").fill("Entered twice");
  await detail.getByRole("button", { name: /^Reverse IM-/ }).click();
  await expect(page.getByText(/IM-\d{4} reversed\./)).toBeVisible();
  await detail.getByRole("button", { name: "Close" }).last().click();
  await expect(page.getByRole("row", { name: /E2E Hosiery House/ })).toContainText("Reversed");

  await page.getByRole("tab", { name: "Items" }).click();
  await page.getByLabel("Search items").fill("E2E Football");
  await expect(page.getByRole("row", { name: /E2E Football Set/ })).not.toContainText("XL 12");
});

test("buying more of an item from its page adds to its existing stock and sizes", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  // 40 pieces of size M already in the godown.
  const articleId = await page.evaluate(async () => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    const res = await fetch("/api/v1/godown/imports", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({
        importDate: new Date().toISOString().slice(0, 10),
        vendor: "E2E First Vendor",
        billNo: null,
        notes: null,
        lines: [{ article: { name: "E2E Topup Tee", code: null }, sizeLabel: "M", quantity: 40, rate: 150 }],
      }),
    });
    if (!res.ok) throw new Error(`import: ${res.status} ${await res.text()}`);
    return ((await res.json()) as { data: { import: { lines: { article: { id: string } }[] } } }).data.import.lines[0]!
      .article.id;
  });

  await page.goto(`/godown/${articleId}`);
  await page.getByRole("button", { name: "Buy more" }).click();

  const form = page.getByRole("dialog", { name: "Import items" });
  await expect(form.locator('[id^="import-item-"]').first()).toContainText("E2E Topup Tee");
  await form.getByLabel("Vendor").fill("E2E Second Vendor");
  // Typed in small letters: still the item's own size M.
  await form.getByLabel("Size, line 1").fill("m");
  await form.getByLabel("Pieces, line 1").fill("50");
  await form.getByLabel("Rate, line 1").fill("200");
  await expect(form).toContainText("Adds to E2E Topup Tee M: in godown 40 → 90");
  await form.getByLabel("Remove line 3").click();
  await form.getByLabel("Remove line 2").click();
  await form.getByRole("button", { name: "Add to godown" }).click();
  await expect(page.getByText(/IM-\d{4}: 50 pieces from E2E Second Vendor in the godown\./)).toBeVisible();

  // One item, one size M of 90; both bills in its history.
  await expect(page.getByRole("list", { name: "Stock by size" })).toContainText("Size M90");
  await expect(page.getByRole("list", { name: "Stock by size" }).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("tab", { name: "In & out" }).click();
  await expect(page.getByRole("row", { name: /E2E Second Vendor/ })).toContainText("50");
  await expect(page.getByRole("row", { name: /E2E First Vendor/ })).toContainText("40");
});
