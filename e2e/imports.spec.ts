import { expect, test } from "@playwright/test";

import { login } from "./helpers";

test("import cards validate and allow sizes to be added and removed on mobile", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/godown?tab=imports");
  await page.getByRole("button", { name: "Import items" }).first().click();
  const form = page.getByRole("dialog", { name: "Import items" });
  const itemBox = await form.locator('[id^="import-item-"]').first().boundingBox();
  const rateBox = await form.getByLabel("Rate per piece, item 1").boundingBox();
  expect(itemBox && rateBox && Math.abs(itemBox.y - rateBox.y) < 3 && itemBox.x + itemBox.width <= rateBox.x).toBe(true);
  await form.getByRole("button", { name: "Add to godown" }).click();
  await expect(form).toContainText("Enter the vendor.");
  await expect(form).toContainText("Add at least one item.");
  await form.locator('[id^="import-item-"]').first().click();
  await page.getByLabel("Search items", { exact: true }).fill("E2E Mobile Tee");
  await page.getByLabel("Search items", { exact: true }).press("Enter");
  await form.getByLabel("Vendor").fill("Mobile Vendor");
  await form.getByLabel("Rate per piece, item 1").fill("5");
  await form.getByLabel("Size, item 1 row 1", { exact: true }).fill("M");
  await form.getByLabel("Pieces, item 1 row 1", { exact: true }).fill("2");
  await form.getByRole("button", { name: "Add size" }).click();
  await expect(form.getByLabel("Size, item 1 row 3", { exact: true })).toBeFocused();
  await form.getByLabel("Remove size, item 1 row 3").click();
  await form.getByRole("button", { name: "Add to godown" }).click();
  // A saved bill opens on its own page.
  await expect(page).toHaveURL(/\/godown\/imports\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: /Import IM-\d{4}/ })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Mobile Vendor");
  await expect(page.getByRole("main")).toContainText("Rs 10.00");
});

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
  await form.getByLabel("Size, item 1 row 1", { exact: true }).fill("XL");
  await form.getByLabel("Pieces, item 1 row 1", { exact: true }).fill("12");
  await form.getByLabel("Rate per piece, item 1").fill("650");

  // The second size shares the item's rate.
  await form.getByLabel("Size, item 1 row 2", { exact: true }).fill("2XL");
  await form.getByLabel("Pieces, item 1 row 2", { exact: true }).fill("7");

  await form.getByRole("button", { name: "Add another item" }).click();
  await form.locator('[id^="import-item-"]').nth(1).click();
  await page.getByLabel("Search items", { exact: true }).fill("E2E Shorts");
  await page.getByLabel("Search items", { exact: true }).press("Enter");
  await form.getByLabel("Size, item 2 row 1", { exact: true }).fill("M");
  await form.getByLabel("Pieces, item 2 row 1", { exact: true }).fill("3");
  await form.getByLabel("Rate per piece, item 2").fill("100.25");
  await expect(form).toContainText("22 pcs · Rs 12,650.75");
  await form.getByRole("button", { name: "Add to godown" }).click();

  // A saved bill opens on its own page.
  await expect(page).toHaveURL(/\/godown\/imports\/[0-9a-f-]{36}$/);
  const detail = page.getByRole("main");
  await expect(detail).toContainText("E2E Hosiery House");
  await expect(detail).toContainText("E2E Football Set");
  await expect(detail).toContainText("Rs 12,650.75");

  // The pieces are stock like any other.
  await page.goto("/godown");
  await page.getByRole("tab", { name: "Items" }).click();
  await page.getByLabel("Search items").fill("E2E Football");

  const row = page.getByRole("row", { name: /E2E Football Set/ });

  await expect(row).toContainText("XL 12");
  await expect(row).toContainText("2XL 7");
  // Bought-only stock is worth its bill at cost.
  await expect(row).toContainText("Rs 12,350.00");

  // Delete the bill from its page: the stock goes back to nothing and the bill leaves the list.
  await page.getByRole("tab", { name: "Imports" }).click();
  await page.getByRole("row", { name: /E2E Hosiery House/ }).click();
  await expect(page).toHaveURL(/\/godown\/imports\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: /More actions for IM-\d{4}/ }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const confirm = page.getByRole("dialog", { name: /Delete import IM-\d{4}\?/ });
  await confirm.getByLabel("Reason (optional)").fill("Entered twice");
  await confirm.getByRole("button", { name: "Delete import" }).click();
  await expect(page.getByText(/IM-\d{4} deleted; its pieces are out of the godown\./)).toBeVisible();
  await page.goto("/godown?tab=imports");
  await expect(page.getByRole("row", { name: /E2E Hosiery House/ })).toHaveCount(0);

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
    const csrf = (
      (await (await fetch("/api/v1/auth/csrf")).json()) as {
        data: { csrfToken: string };
      }
    ).data.csrfToken;
    const res = await fetch("/api/v1/godown/imports", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({
        importDate: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date()),
        vendor: "E2E First Vendor",
        billNo: null,
        notes: null,
        lines: [
          {
            article: { name: "E2E Topup Tee", code: null },
            sizeLabel: "M",
            quantity: 40,
            rate: 150,
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`import: ${res.status} ${await res.text()}`);
    return (
      (await res.json()) as {
        data: { import: { lines: { article: { id: string } }[] } };
      }
    ).data.import.lines[0]!.article.id;
  });

  await page.goto(`/godown/${articleId}`);
  await page.getByRole("button", { name: "Buy more" }).click();

  const form = page.getByRole("dialog", { name: "Import items" });
  await expect(form.locator('[id^="import-item-"]').first()).toContainText("E2E Topup Tee");
  await form.getByLabel("Vendor").fill("E2E Second Vendor");
  // Typed in small letters: still the item's own size M.
  await form.getByLabel("Size, item 1 row 1", { exact: true }).fill("m");
  await form.getByLabel("Pieces, item 1 row 1", { exact: true }).fill("50");
  await form.getByLabel("Rate per piece, item 1").fill("200");
  await expect(form).toContainText("Adds to E2E Topup Tee M: in godown 40 → 90");
  await form.getByRole("button", { name: "Add to godown" }).click();
  await expect(page.getByText(/IM-\d{4}: 50 pieces from E2E Second Vendor in the godown\./)).toBeVisible();

  // One item, one size M of 90; both bills in its history.
  await expect(page.getByRole("list", { name: "Stock by size" })).toContainText("Size M90");
  await expect(page.getByRole("list", { name: "Stock by size" }).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("tab", { name: "In & out" }).click();
  await expect(page.getByRole("row", { name: /E2E Second Vendor/ })).toContainText("50");
  await expect(page.getByRole("row", { name: /E2E First Vendor/ })).toContainText("40");
});
