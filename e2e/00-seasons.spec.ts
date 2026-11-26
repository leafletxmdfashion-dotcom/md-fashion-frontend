import { expect, test, type Page } from "@playwright/test";

import { login } from "./helpers";

// Runs first (file name), before other specs post today's work: it builds a past season in 2025
// and leaves the next one open from 1 Jan 2026, so everything later specs post lands in it.

/** Posts JSON through the app's own session; returns status and body. */
function api(page: Page, url: string, body: object) {
  return page.evaluate(
    async ({ url, body }) => {
      const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data
        .csrfToken;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(body),
      });

      return { status: res.status, body: (await res.json()) as { error?: { message: string } } };
    },
    { url, body },
  );
}

const purchase = (inwardDate: string) => ({
  fabricName: "E2E Season Rib",
  unit: "KG",
  inwardDate,
  quantity: 20,
  rate: 300,
});

test("seasons: start, end and start again; a past season opens read-only and lists only its own work", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  // 1 · The first season, from 1 Jan 2025.
  await page.getByRole("link", { name: "Seasons" }).click();
  await expect(page.getByText("No season started yet")).toBeVisible();
  await page.getByRole("button", { name: "Start first season" }).click();

  const start = page.getByRole("dialog", { name: "Start your first season" });

  // Just a name and a start date: no kinds, no planned length.
  await start.getByLabel("Season name").fill("Winter 81");
  await start.getByLabel("Starts on").fill("2025-01-01");
  await start.getByRole("button", { name: "Start season" }).click();
  await expect(page.getByText("Winter 81 has started.")).toBeVisible();

  const winter = page.getByRole("region", { name: "Winter 81" });

  await expect(winter).toContainText(/Day [\d,]+ · started 1 Jan 2025 by/);

  // Rename it, then work in it.
  await winter.getByRole("button", { name: "Edit" }).click();

  const edit = page.getByRole("dialog", { name: "Edit Winter 81" });

  await edit.getByLabel("Season name").fill("Winter 2081");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Season saved.")).toBeVisible();
  expect((await api(page, "/api/v1/fabrics/inwards", purchase("2025-06-01"))).status).toBe(201);

  // 2 · End it. The dialog ends it today and says what carries on; to build a past season, this one
  // is ended on 31 Dec 2025 through the API.
  await page.getByRole("button", { name: "End season" }).click();

  const end = page.getByRole("dialog", { name: "End Winter 2081 today?" });

  await expect(end.getByText("Carries on into the next season")).toBeVisible();
  await expect(end.getByText("Fabric in store")).toBeVisible();
  await end.getByRole("button", { name: "Keep it open" }).click();

  const { id } = await page.evaluate(
    async () => ((await (await fetch("/api/v1/seasons")).json()) as { data: { current: { id: string } } }).data.current,
  );

  expect((await api(page, `/api/v1/seasons/${id}/end`, { endDate: "2025-12-31" })).status).toBe(200);
  await page.reload();
  await expect(page.getByText("No season is open", { exact: true })).toBeVisible();

  const none = await api(page, "/api/v1/fabrics/inwards", purchase(new Date().toISOString().slice(0, 10)));

  expect(none.status).toBe(409);
  expect(none.body.error?.message).toBe("No season is open. Start the next season on the Seasons page first.");

  // 3 · The next season starts the day after.
  await page.getByRole("button", { name: "Start next season" }).click();

  const next = page.getByRole("dialog", { name: "Start the next season" });

  await expect(next.getByLabel("Starts on")).toHaveValue("2026-01-01");
  // The name is suggested from the last one ("Winter 2081" → "Winter 2082"); typed over here.
  await expect(next.getByLabel("Season name")).toHaveValue("Winter 2082");
  await next.getByLabel("Season name").fill("Summer 2082");
  await next.getByRole("button", { name: "Start season" }).click();
  await expect(page.getByText("Summer 2082 has started.")).toBeVisible();

  const closed = await api(page, "/api/v1/fabrics/inwards", purchase("2025-06-02"));

  expect(closed.status).toBe(409);
  expect(closed.body.error?.message).toMatch(/^Winter 2081 is closed, so nothing can be dated 2 Jun 2025\./);

  // 4 · The current season starts fresh: Winter's purchase is not in its list.
  await page.goto("/fabric/purchases");
  await expect(page.getByRole("button", { name: "Add purchase" }).first()).toBeVisible();
  await expect(page.getByRole("row", { name: /E2E Season Rib/ })).toHaveCount(0);

  // 5 · Switch to Winter: same page, read-only, only its own work.
  await page.getByRole("button", { name: /Season shown: Summer 2082/ }).click();
  await page.getByRole("menuitem", { name: /Winter 2081/ }).click();
  await expect(page).toHaveURL(/season=winter-2081/);
  await expect(page.getByRole("status").filter({ hasText: "Viewing Winter 2081" })).toBeVisible();
  await expect(page.getByRole("row", { name: /E2E Season Rib/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add purchase" })).toHaveCount(0);

  // Moving around keeps the past season.
  await page.getByRole("link", { name: "Cutting", exact: true }).click();
  await expect(page).toHaveURL(/\/cutting\?season=winter-2081/);
  await expect(page.getByText("Viewing Winter 2081").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "New cutting" })).toHaveCount(0);

  // 6 · Back to the current season.
  await page.getByRole("button", { name: "Back to Summer 2082" }).click();
  await expect(page).not.toHaveURL(/season=/);
  await expect(page.getByText("Viewing Winter 2081").filter({ visible: true })).toHaveCount(0);
  await page.goto("/fabric/purchases");
  await expect(page.getByRole("row", { name: /E2E Season Rib/ })).toHaveCount(0);

  // All seasons shows everything.
  await page.getByRole("button", { name: /Season shown: Summer 2082/ }).click();
  await page.getByRole("menuitem", { name: /All seasons/ }).click();
  await expect(page.getByRole("row", { name: /E2E Season Rib/ })).toBeVisible();
  await page.getByRole("button", { name: /Season shown: All seasons/ }).click();
  await page.getByRole("menuitem", { name: /Summer 2082/ }).click();
  await expect(page).not.toHaveURL(/season=/);

  // 7 · The ended season is a folder on the Seasons page; it opens read-only.
  await page.goto("/seasons");
  await page.getByRole("link", { name: "Open Winter 2081" }).click();
  await expect(page).toHaveURL(/\/dashboard\?season=winter-2081/);
  await expect(page.getByText("Viewing Winter 2081").filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to Summer 2082" }).click();
  await expect(page.getByText("Viewing Winter 2081").filter({ visible: true })).toHaveCount(0);

  // 8 · Its summary: grouped under the year it started, with the figures it closed with.
  await page.goto("/seasons");
  await expect(page.getByRole("heading", { name: "2025", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Winter 2081" })).toContainText("Cut");
  await page.getByRole("button", { name: "Season summary" }).click();
  await expect(page.getByRole("heading", { name: "Winter 2081", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Handed on to the next season" })).toBeVisible();
  await expect(page.getByText("Fabric in store")).toBeVisible();
  await expect(page.getByText("No lot was worked this season.")).toBeVisible();
});
