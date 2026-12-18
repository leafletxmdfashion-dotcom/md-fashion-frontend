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
  await expect(page.getByRole("heading", { name: "Start your first season" })).toBeVisible();
  await page.getByRole("button", { name: "Start season" }).click();

  const start = page.getByRole("dialog", { name: "Start your first season" });

  // Just a name and a start date: no kinds, no planned length.
  await start.getByLabel("Season name").fill("Winter 81");
  await start.getByLabel("Starts on").fill("2025-01-01");
  await start.getByRole("button", { name: "Start season" }).click();
  await expect(page.getByText("Winter 81 has started.")).toBeVisible();

  const winter = page.getByRole("region", { name: "Winter 81" });

  await expect(winter).toContainText(/Started 1 Jan 2025 · [\d,]+ days? running/);

  // Rename it, then work in it.
  await winter.getByRole("button", { name: "Edit" }).click();

  const edit = page.getByRole("dialog", { name: "Edit Winter 81" });

  await edit.getByLabel("Season name").fill("Winter 2081");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Season saved.")).toBeVisible();
  expect((await api(page, "/api/v1/fabrics/inwards", purchase("2025-06-01"))).status).toBe(201);
  // A tailor is owed Rs 500 from this season: the next one opens with it.
  expect(
    (await api(page, "/api/v1/karigars", { name: "E2E Season Tailor", category: "KARIGAR", payMode: "PER_PIECE", payRate: 5 }))
      .status,
  ).toBe(201);

  const tailor = await page.evaluate(
    async () =>
      ((await (await fetch("/api/v1/payments/people?search=E2E%20Season%20Tailor")).json()) as {
        data: { people: { id: string }[] };
      }).data.people[0]!.id,
  );

  expect(
    (await api(page, "/api/v1/payments/entries", { karigarId: tailor, type: "CREDIT", amount: 500, entryDate: "2025-06-01" }))
      .status,
  ).toBe(201);

  // 2 · End it. The wizard ends it today: blockers, the open work that carries on, cutting pay and
  // the season in numbers. To build a past season, this one is ended on 31 Dec 2025 through the API.
  await page.getByRole("button", { name: "End season" }).click();

  const end = page.getByRole("dialog", { name: "End Winter 2081" });

  await expect(end.getByText("Nothing is blocking.")).toBeVisible();
  await expect(end.getByRole("heading", { name: "Open work that carries on" })).toBeVisible();
  await expect(end.getByRole("listitem").filter({ hasText: "fabric in store" })).toContainText("20");
  await expect(end.getByRole("heading", { name: "Winter 2081 in numbers" })).toBeVisible();
  await expect(end.getByRole("button", { name: "End Winter 2081" })).toBeDisabled();
  await end.getByRole("button", { name: "Cancel" }).click();

  const { id } = await page.evaluate(
    async () => ((await (await fetch("/api/v1/seasons")).json()) as { data: { current: { id: string } } }).data.current,
  );

  expect((await api(page, `/api/v1/seasons/${id}/end`, { endDate: "2025-12-31" })).status).toBe(200);
  await page.reload();
  await expect(page.getByText("No season is open.").first()).toBeVisible();

  const none = await api(page, "/api/v1/fabrics/inwards", purchase(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date())));

  expect(none.status).toBe(409);
  expect(none.body.error?.message).toBe("No season is open. Start the next season on the Seasons page first.");

  // 3 · The next season can start on the same day.
  await page.getByRole("button", { name: "Start season" }).click();

  const next = page.getByRole("dialog", { name: "Start season" });

  await expect(next.getByLabel("Starts on")).toHaveValue("2025-12-31");
  // The name is suggested from the last one ("Winter 2081" → "Winter 2082"); typed over here.
  await expect(next.getByLabel("Season name")).toHaveValue("Winter 2082");
  await next.getByLabel("Season name").fill("Summer 2082");
  await next.getByRole("button", { name: "Start season" }).click();
  await expect(page.getByText("Summer 2082 has started.")).toBeVisible();

  // The tailor's account in the new season: its own figures, and the Rs 500 explained as brought forward.
  await page.goto(`/karigar/payments?person=${tailor}`);

  const owed = page.getByRole("note").filter({ hasText: "Brought forward" });

  await expect(owed).toContainText("Rs 500.00 to pay");
  await expect(page.getByText("Earned · Summer 2082")).toBeVisible();
  await expect(page.getByText("Balance · to pay")).toBeVisible();
  await owed.getByRole("button", { name: "Show all seasons" }).click();
  await expect(page).toHaveURL(/season=all/);
  await expect(page.getByRole("note").filter({ hasText: "Brought forward" })).toHaveCount(0);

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

  // 7 · The ended season is a card on the Seasons page; "Open in app" shows it read-only.
  await page.goto("/seasons");

  const card = page.getByRole("listitem").filter({ hasText: "Winter 2081" });

  await card.getByRole("link", { name: "Open in app" }).click();
  await expect(page).toHaveURL(/\/dashboard\?season=winter-2081/);
  await expect(page.getByText("Viewing Winter 2081").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Showing this season’s activity and closing balances.", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Needs attention" })).toHaveCount(0);
  await page.goto("/costing?season=winter-2081");
  await expect(page.getByText("Costs and piece counts are shown at season close.", { exact: false })).toBeVisible();
  await page.goto("/packing?season=winter-2081");
  await expect(page.getByText("Showing packing activity for this season.", { exact: false })).toBeVisible();
  await expect(page.getByText("Packed today", { exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "By team" }).click();
  await expect(page.getByText("Selected season", { exact: true })).toBeVisible();
  await page.goto("/godown?season=winter-2081");
  await expect(page.getByText("Stock and movements are shown at season close.", { exact: false })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: /In production/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Back to Summer 2082" }).click();
  await expect(page.getByText("Viewing Winter 2081").filter({ visible: true })).toHaveCount(0);

  // 8 · Its summary: grouped under the year it started, with the figures it closed with.
  await page.goto("/seasons");
  await expect(page.getByRole("heading", { name: "2025", exact: true })).toBeVisible();
  await expect(card).toContainText("Cut");
  await expect(card).toContainText("Dispatched");
  await card.getByRole("link", { name: "Season summary" }).click();
  await expect(page.getByRole("heading", { name: "Winter 2081", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Handed on to the next season" })).toBeVisible();
  // Overview first; then one area at a time from the tab strip, in the order work flows.
  await expect(page.locator("#overview").getByText("Fabric in store")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Highlights" })).toBeVisible();

  const areas = page.getByRole("tablist", { name: "Season detail" });

  await expect(page.getByRole("region", { name: "Fabric ledger" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Godown" })).toBeHidden();
  await areas.getByRole("tab", { name: "Packing & godown" }).click();
  await expect(page).toHaveURL(/area=packing/);
  await expect(page.getByRole("region", { name: "Godown" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Fabric ledger" })).toBeHidden();
  await areas.getByRole("tab", { name: /^Lots/ }).click();
  await expect(page.getByText("No lot was worked this season.")).toBeVisible();
  // Summary tables page by 5 rows: no rows-per-page picker.
  await expect(page.getByRole("combobox", { name: "Rows per page" })).toHaveCount(0);

  // The read-only banner and the season menu both lead back to a past season's summary.
  await page.goto("/dashboard?season=winter-2081");
  await page.getByRole("link", { name: "Season summary" }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { name: "Winter 2081", level: 1 })).toBeVisible();
  await page.goto("/dashboard?season=winter-2081");
  await page.getByRole("button", { name: /Season shown: Winter 2081/ }).click();
  await page.getByRole("menuitem", { name: "Summary of Winter 2081" }).click();
  // The summary may keep ?season= from the page it was opened on.
  await expect(page).toHaveURL(/\/seasons\/[\w-]+(\?|$)/);

  // 9 · The next season shows what it carried in: the fabric still in store from Winter 2081.
  const current = await page.evaluate(
    async () => ((await (await fetch("/api/v1/seasons")).json()) as { data: { current: { id: string } } }).data.current,
  );

  await page.goto(`/seasons/${current.id}?area=carried`);

  const carried = page.getByRole("region", { name: "Carried in from Winter 2081" });

  await expect(carried).toBeVisible();
  await expect(carried.getByRole("row", { name: /E2E Season Rib/ })).toContainText("20 kg");

  // …and its ledger opens with that fabric brought forward.
  await page.goto("/fabric/ledger");

  await page.getByRole("button", { name: /Brought forward/ }).click();

  const forward = page.getByRole("dialog", { name: "Brought forward from Winter 2081" });

  await expect(forward.getByRole("button", { name: /E2E Season Rib/ })).toContainText("20 kg");
  await forward.getByRole("button", { name: /E2E Season Rib/ }).click();
  await expect(forward).toBeHidden();

  // End one season and start its successor today, then post work on each side of the transition.
  const addPurchase = async (fabricName: string) => {
    await page.goto("/fabric/purchases");
    await page.getByRole("button", { name: "Add purchase" }).first().click();
    const form = page.getByRole("dialog", { name: "Add purchase" });
    await form.getByLabel("Fabric name").fill(fabricName);
    await form.getByLabel("Quantity").fill("10");
    await form.getByLabel("Rate", { exact: true }).fill("100");
    await form.getByRole("button", { name: "Add purchase" }).click();
    await expect(form).toBeHidden();
  };
  await addPurchase("Before same day transition");
  await page.goto("/seasons");
  await page.getByRole("button", { name: "End season" }).click();
  const ending = page.getByRole("dialog", { name: "End Summer 2082" });
  await ending.getByRole("checkbox", { name: "I understand Summer 2082 will be locked." }).check();
  await ending.getByRole("button", { name: "End Summer 2082" }).click();
  const ended = page.getByRole("dialog", { name: "Summer 2082 has ended" });
  await ended.getByRole("button", { name: "Start the next season" }).click();
  const sameDay = page.getByRole("dialog", { name: "Start season" });
  const factoryDay = await page.evaluate(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date()));
  await expect(sameDay.getByLabel("Starts on")).toHaveValue(factoryDay);
  await sameDay.getByLabel("Season name").fill("Boundary 2082");
  await sameDay.getByRole("button", { name: "Start season" }).click();
  await expect(page.getByText("Boundary 2082 has started.")).toBeVisible();
  await addPurchase("After same day transition");
  await expect(page.getByRole("row", { name: /After same day transition/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Before same day transition/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Season shown: Boundary 2082/ }).click();
  await page.getByRole("menuitem", { name: /Summer 2082/ }).click();
  await expect(page.getByRole("row", { name: /Before same day transition/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /After same day transition/ })).toHaveCount(0);
});
