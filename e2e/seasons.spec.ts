import { expect, test } from "@playwright/test";

import { login } from "./helpers";

// The first season is started from an early date and left open: the specs after this one post
// work dated today, which must land in an open season.
test("an owner starts the first season, sees its progress, edits it, and reads what ending it does", async ({
  page,
}) => {
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.getByRole("link", { name: "Seasons" }).click();
  await expect(page.getByRole("heading", { name: "Seasons", level: 1 })).toBeVisible();
  await expect(page.getByText("No season started yet")).toBeVisible();
  await expect(page.getByText("Your ended seasons will appear here.")).toBeVisible();

  await page.getByRole("button", { name: "Start first season" }).click();

  const form = page.getByRole("dialog", { name: "Start your first season" });

  // The name follows the season and year until it is typed over.
  await form.getByRole("radio", { name: "Winter" }).click();
  await form.getByLabel("Year (BS)").fill("2081");
  await expect(form.getByLabel("Name")).toHaveValue("Winter 2081");
  await form.getByLabel("Starts on").fill("2025-01-01");
  await form.getByRole("radio", { name: "6 months" }).click();
  await expect(form.getByLabel("Planned to end on")).toHaveValue("2025-06-30");
  await expect(form).toContainText("Winter 2081 runs from 1 Jan 2025, planned to about 30 Jun 2025 (181 days).");
  await form.getByRole("button", { name: "Start season" }).click();
  await expect(page.getByText("Winter 2081 has started.")).toBeVisible();

  const current = page.getByRole("region", { name: "Winter 2081" });

  await expect(current).toContainText("Open");
  await expect(current).toContainText("Started 1 Jan 2025 by");
  await expect(current).toContainText("days past the planned end");
  await expect(page.getByRole("button", { name: "Start season" })).toHaveCount(0);

  // Edit: a later planned end, and a new name.
  await current.getByRole("button", { name: "Edit" }).click();

  const edit = page.getByRole("dialog", { name: "Edit Winter 2081" });

  await edit.getByLabel("Name").fill("Winter 2081 (long)");
  await edit.getByLabel("Planned to end on").fill("2030-12-31");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Season saved.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Winter 2081 (long)" })).toContainText("days left");

  // End season explains itself; kept open here.
  await page.getByRole("button", { name: "End season" }).click();

  const end = page.getByRole("dialog", { name: "End Winter 2081 (long)?" });

  await expect(end).toContainText("The next season is not started for you.");
  await expect(end).toContainText("carry on into the next season by themselves");
  await end.getByRole("button", { name: "Keep it open" }).click();
  await expect(end).toHaveCount(0);
});
