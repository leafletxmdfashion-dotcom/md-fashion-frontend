import { expect, test, type Page } from "@playwright/test";

import { addDays, formatDay, toCalendarIso } from "../lib/calendar";
import { login } from "./helpers";

// Runs last (file name). Each user picks AD or BS; the same stored record reads correctly in both,
// and dates typed in BS are saved as the right AD day. 00-seasons leaves the open season starting
// today (factory time) with earlier days in a closed season.

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());

async function chooseCalendar(page: Page, label: "Nepali (BS)" | "English (AD)") {
  await page.goto("/account");

  const choice = page.getByRole("radio", { name: label });

  if ((await choice.getAttribute("aria-checked")) === "true") return;

  await choice.click();
  await expect(page.getByText(label === "Nepali (BS)" ? "Dates are now in Nepali (BS)." : "Dates are now in English (AD).")).toBeVisible();
}

test("a BS user types and reads Nepali dates; an AD user sees the same record in AD", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  await chooseCalendar(page, "Nepali (BS)");

  await page.goto("/fabric/purchases");
  await page.getByRole("button", { name: "Add purchase" }).first().click();

  const purchase = page.getByRole("dialog", { name: "Add purchase" });
  const date = purchase.getByLabel("Date", { exact: true });

  // Today, shown in BS.
  await expect(date).toHaveValue(toCalendarIso(today, "BS"));

  await purchase.getByLabel("Fabric name").fill("BS Calendar Rib");
  await purchase.getByLabel("Quantity").fill("12");
  await purchase.getByLabel("Rate", { exact: true }).fill("100");

  // A day Mangsir 2083 does not have is refused, not rolled into Poush.
  await date.fill("2083-08-30");
  await expect(purchase.getByText(/Type the date as YYYY-MM-DD in Bikram Sambat/)).toBeVisible();

  // An AD date typed by habit is caught instead of being saved ~57 years off.
  await date.fill(today);
  await expect(purchase.getByText(/looks like an English \(AD\) year/)).toBeVisible();

  // A day in the closed season: the server refuses it and names the day in BS.
  const past = addDays(today, -20);

  await date.fill(toCalendarIso(past, "BS"));
  await purchase.getByRole("button", { name: "Add purchase" }).click();
  await expect(purchase.getByRole("alert")).toContainText(`nothing can be dated ${formatDay(past, "BS")}`);

  await date.fill(toCalendarIso(today, "BS"));
  await purchase.getByRole("button", { name: "Add purchase" }).click();
  await expect(purchase).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "BS Calendar Rib" }).first()).toContainText(formatDay(today, "BS"));

  // Picking from the Nepali month gives the same AD day as typing it.
  await page.getByRole("button", { name: "Add purchase" }).first().click();
  await purchase.getByLabel("Fabric name").fill("BS Calendar Rib");
  await page.getByRole("option", { name: "BS Calendar Rib" }).click();
  await purchase.getByLabel("Quantity").fill("3");
  await purchase.getByLabel("Rate", { exact: true }).fill("100");
  await date.fill("");
  await purchase.getByRole("button", { name: "Choose a date from the Nepali calendar" }).click();
  await page.getByRole("button", { name: `${formatDay(today, "BS")} (${formatDay(today, "AD")})` }).click();
  await expect(date).toHaveValue(toCalendarIso(today, "BS"));
  await purchase.getByRole("button", { name: "Add purchase" }).click();
  await expect(purchase).toBeHidden();

  const rows = page.getByRole("row").filter({ hasText: "BS Calendar Rib" });

  await expect(rows).toHaveCount(2);

  // The same records read in AD for an AD user (here: the same person switching back).
  await chooseCalendar(page, "English (AD)");
  await page.goto("/fabric/purchases");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: formatDay(today, "AD") })).toHaveCount(2);
  await expect(rows.filter({ hasText: formatDay(today, "BS") })).toHaveCount(0);
});

test("season start shows in BS and may be set in the future; posted work keeps it", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);
  await chooseCalendar(page, "Nepali (BS)");

  await page.goto("/seasons");
  await expect(page.getByText(`Started ${formatDay(today, "BS")}`)).toBeVisible();
  await page.getByRole("button", { name: "Edit" }).first().click();

  const edit = page.getByRole("dialog", { name: /^Edit / });
  const start = edit.getByLabel("Starts on");

  await expect(start).toHaveValue(toCalendarIso(today, "BS"));

  // The form takes a future start; the server refuses it here because work is already posted in
  // this season today, and says which day, in BS.
  await start.fill(toCalendarIso(addDays(today, 30), "BS"));
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit.getByText(`is dated ${formatDay(today, "BS")}. Start the season on or before that date.`, { exact: false }).first()).toBeVisible();

  await edit.getByRole("button", { name: "Cancel" }).click();
  await chooseCalendar(page, "English (AD)");
});

test("the calendar switches from the top bar on any page, and from Account", async ({ page }) => {
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  // Top bar, without leaving the page.
  await page.goto("/fabric/purchases");

  const topBar = page.getByRole("radiogroup", { name: "Date calendar" });

  await expect(topBar.getByRole("radio", { name: "AD" })).toBeChecked();
  await topBar.getByRole("radio", { name: "BS" }).click();
  await expect(page.getByText("Dates are now in Nepali (BS).")).toBeVisible();
  await expect(page).toHaveURL(/\/fabric\/purchases$/);
  await expect(page.getByRole("row").filter({ hasText: "BS Calendar Rib" }).first()).toContainText(formatDay(today, "BS"));

  // Not in Settings (company-wide); Account shows the same choice and switches back.
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "Calendar", exact: true })).toHaveCount(0);
  await page.goto("/account");

  const account = page.getByRole("radiogroup", { name: "Calendar", exact: true });

  await expect(account.getByRole("radio", { name: "Nepali (BS)" })).toBeChecked();
  await account.getByRole("radio", { name: "English (AD)" }).click();
  await expect(page.getByText("Dates are now in English (AD).")).toBeVisible();
  await expect(topBar.getByRole("radio", { name: "AD" })).toBeChecked();
});
