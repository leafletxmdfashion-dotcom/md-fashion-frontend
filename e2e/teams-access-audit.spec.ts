import { expect, test, type Page } from "@playwright/test";

import { login } from "./helpers";

// The admin tools as an owner uses them: making a packing team on the Teams page, giving
// one person an extra right on top of their role (and taking it back), and finding both
// changes in the audit log with who, why and from where.
test.describe.configure({ mode: "serial" });

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await login(page, email);
  await expect(page).toHaveURL(/\/dashboard$/);
}

/** Posts JSON through the app's own session (CSRF included); throws on any error status. */
async function api(page: Page, url: string, body: object) {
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

      return ((await res.json()) as { data: Record<string, { id: string }> }).data;
    },
    { url, body },
  );
}

test("an owner makes a packing team on the Teams page", async ({ page }) => {
  await signIn(page, "owner@garment.test");

  for (const name of ["Zara Packer", "Zoya Packer"]) {
    await api(page, "/api/v1/karigars", { name, category: "PACKING_STAFF", payMode: "PER_PIECE", payRate: 0 });
  }

  await page.goto("/teams");
  await expect(page.getByRole("heading", { name: "Teams" })).toBeVisible();
  await page.getByRole("button", { name: "New team" }).first().click();

  const form = page.getByRole("dialog", { name: "New team" });

  // No share fields any more: pay is split equally.
  await expect(form.getByText(/%/)).toHaveCount(0);
  await form.getByRole("radio", { name: /Packing/ }).click();
  await form.getByLabel("Team name").fill("Zed Packing");
  await form.getByRole("button", { name: "Create team" }).click();
  await expect(form.getByText("Add at least one member.")).toBeVisible();

  for (const name of ["Zara", "Zoya"]) {
    await form.getByLabel("Add a member").fill(name);
    await page.getByRole("option", { name: new RegExp(`${name} Packer`) }).click();
  }

  await expect(form.getByRole("list", { name: "Members" }).getByRole("listitem")).toHaveCount(2);
  await expect(form).toContainText("Packing team · 2 members · split equally");
  await form.getByRole("button", { name: "Create team" }).click();
  await expect(page.getByText(/Zed Packing \(PT-\d{3}\) created/)).toBeVisible();

  await page.getByRole("tab", { name: /Packing/ }).click();
  await expect(page).toHaveURL(/kind=PACKING/);

  const card = page.getByRole("main").getByRole("listitem").filter({ hasText: "Zed Packing" });

  await expect(card).toContainText("Zara Packer, Zoya Packer");
  await expect(card).toContainText("pcs packed this month");

  // The type is fixed once made.
  await card.getByRole("button", { name: "Edit Zed Packing" }).click();

  const edit = page.getByRole("dialog", { name: "Edit Zed Packing" });

  await expect(edit.getByRole("radio", { name: /Jogadi/ })).toBeDisabled();
  await edit.getByRole("button", { name: "Cancel" }).click();
});

test("staff can be archived and restored in Jogadi, or removed from the team", async ({ page }) => {
  await signIn(page, "owner@garment.test");
  const memberIds = [];
  for (const name of ["Bina Roster", "Dawa Roster"]) {
    const { karigar } = await api(page, "/api/v1/karigars", { name, category: "KARIGAR", payMode: "PER_PIECE" });
    memberIds.push(karigar!.id);
  }
  await api(page, "/api/v1/teams", {
    name: "Roster Jogadi",
    members: memberIds.map((karigarId) => ({ karigarId })),
  });

  // Bina's row on the Active or Archived staff list.
  const staffRow = async (list: "active" | "archived") => {
    await page.goto(list === "archived" ? "/karigar?roster=archived" : "/karigar");
    await page.getByRole("searchbox", { name: "Search staff and karigars" }).fill("Bina Roster");
    return page.getByRole("row", { name: /Bina Roster/ });
  };
  const rowAction = async (list: "active" | "archived", name: RegExp) => {
    const row = await staffRow(list);
    await row.getByRole("button", { name: "Row actions" }).click();
    await page.getByRole("menuitem", { name }).click();
    await expect(row).toBeHidden();
  };
  const openTeam = async () => {
    await page.goto("/teams");
    await page.getByRole("button", { name: "Edit Roster Jogadi" }).click();
    return page.getByRole("dialog", { name: "Edit Roster Jogadi" });
  };

  await rowAction("active", /^Archive/);
  await expect(await staffRow("archived")).toContainText(/Archived|Inactive/);

  let edit = await openTeam();
  const bina = edit.getByRole("listitem").filter({ hasText: "Bina Roster" });
  await expect(bina).toContainText("Inactive");
  const picker = edit.getByRole("combobox", { name: "Add a member" });
  await edit.getByRole("button", { name: "Remove Bina Roster" }).click();
  await picker.fill("Bina Roster");
  await expect(page.getByText("No karigar found.")).toBeVisible();
  await picker.press("Escape");
  await edit.getByRole("button", { name: "Cancel" }).click();

  await rowAction("archived", /^Restore/);
  await expect(await staffRow("active")).toBeVisible();

  edit = await openTeam();
  await expect(edit.getByRole("listitem").filter({ hasText: "Bina Roster" })).toBeVisible();
  await expect(edit.getByRole("listitem").filter({ hasText: "Bina Roster" })).not.toContainText("Inactive");
  await edit.getByRole("button", { name: "Remove Bina Roster" }).click();
  await edit.getByRole("button", { name: "Remove Dawa Roster" }).click();
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit).toBeHidden();
  const card = page.getByRole("main").getByRole("listitem").filter({ hasText: "Roster Jogadi" });
  await expect(card).toContainText("No active members");

  edit = await openTeam();
  await expect(edit.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
  await edit.getByRole("button", { name: "Cancel" }).click();
  await expect(await staffRow("active")).toContainText("Active");
});

test("an owner gives staff one extra right, it applies at once, and taking it back restores the role", async ({
  page,
  browser,
}) => {
  await signIn(page, "owner@garment.test");
  await page.goto("/roles");
  await page.getByRole("tab", { name: "People access" }).click();
  await page.getByRole("searchbox", { name: "Search people" }).fill("Sam Staff");
  await page.getByRole("row", { name: /Sam Staff/ }).click();

  const sheet = page.getByRole("dialog", { name: "Sam Staff" });
  const godown = sheet.getByRole("group", { name: "Godown" });
  const view = godown.getByRole("switch", { name: /^View/ });

  await expect(view).not.toBeChecked();
  await view.click();
  await expect(view).toBeChecked();
  await expect(godown).toContainText("Added");
  await sheet.getByRole("button", { name: "Save access" }).click();
  await expect(sheet.getByText(/Say why access is changing/)).toBeVisible();
  await sheet.getByLabel(/^Why\?/).fill("Covering the godown this week");
  await sheet.getByRole("button", { name: "Save access" }).click();
  await expect(page.getByText("Access for Sam Staff saved")).toBeVisible();
  await expect(sheet).toContainText("Covering the godown this week");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("row", { name: /Sam Staff/ })).toContainText("+1 added");

  // Sam now sees the godown.
  const context = await browser.newContext();
  const sam = await context.newPage();

  await signIn(sam, "staff@garment.test");
  await sam.goto("/godown");
  await expect(sam.getByRole("heading", { name: "Godown" })).toBeVisible();

  // Taken back: the role decides again.
  await page.getByRole("row", { name: /Sam Staff/ }).click();
  await sheet.getByRole("button", { name: "Reset to role" }).click();
  await sheet.getByLabel(/^Why\?/).fill("Week over");
  await sheet.getByRole("button", { name: "Save access" }).click();
  await expect(page.getByText("Access for Sam Staff saved")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("row", { name: /Sam Staff/ })).toContainText("Role default");

  await sam.goto("/godown");
  await expect(sam.getByText("You don't have access to this page")).toBeVisible();

  // Sam cannot open the audit log.
  await sam.goto("/audit-log");
  await expect(sam.getByText("You don't have access to this page")).toBeVisible();
  await context.close();
});

test("the audit log finds who changed access, why, and from where", async ({ page }) => {
  await signIn(page, "owner@garment.test");
  await page.goto("/audit-log");
  await expect(page.getByRole("heading", { name: "Audit Log" })).toBeVisible();

  await page.getByLabel("Action").click();
  await page.getByRole("option", { name: /Personal access changed/ }).click();
  await expect(page.getByText("Action: Personal access changed")).toBeVisible();

  const rows = page.getByRole("row", { name: /Personal access changed/ });

  await expect(rows).toHaveCount(2);
  await page.getByRole("searchbox", { name: "Search the audit log" }).fill("Covering the godown");
  await expect(rows).toHaveCount(1);
  await rows.first().click();

  const sheet = page.getByRole("dialog", { name: "Personal access changed" });

  await expect(sheet).toContainText("Olivia Owner");
  await expect(sheet).toContainText("Role then");
  await expect(sheet).toContainText("Sam Staff");
  await expect(sheet).toContainText("Covering the godown this week");
  await expect(sheet.getByRole("button", { name: "Copy IP address" })).toBeVisible();
  await expect(sheet).toContainText(/Edge|Chrome/);

  // Pivot to everything done to Sam.
  await sheet.getByRole("button", { name: "Their history" }).click();
  await expect(page.getByText(/By or to Sam Staff/)).toBeVisible();
  await expect(page.getByRole("row", { name: /Personal access changed/ })).toHaveCount(2);

  // Failed sign-ins are their own view.
  await page.getByRole("button", { name: "Clear all" }).click();
  await page.getByLabel("Outcome").click();
  await page.getByRole("option", { name: "Failed" }).click();
  await expect(page.getByText("Failed only")).toBeVisible();
});

test("the dashboard shows the flow, where pieces are, and follows the period filter", async ({ page }) => {
  await signIn(page, "owner@garment.test");

  // Something cut today, so the flow has numbers (this spec may run on its own).
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
  const fabric = (
    (await api(page, "/api/v1/fabrics/inwards", {
      fabricName: "Dash Jersey",
      unit: "KG",
      inwardDate: today,
      quantity: 50,
      rate: 400,
    })) as unknown as { inward: { fabric: { id: string } } }
  ).inward.fabric.id;
  const master = (
    await api(page, "/api/v1/karigars", {
      name: "Dash Cutter",
      category: "CUTTING_MASTER",
      payMode: "PER_PIECE",
      payRate: 0,
    })
  ).karigar!.id;
  const created = await api(page, "/api/v1/production-lots", {
    lotNumber: "DASH-1",
    article: { name: "Dash Tee" },
    fabricId: fabric,
    productionDate: today,
    targetQuantity: null,
    cutting: {
      cuttingMasterId: master,
      cuttingDate: today,
      marker: { measuredPalaKg: "2", weightSource: "MEASURED", repetitionsPerLayer: 1 },
      sizes: [{ label: "M", piecesPerPala: 2 }],
      colours: [{ name: "Grey", rolls: [{ issuedKg: "10" }] }],
    },
  });

  await api(page, `/api/v1/cutting-batches/${created.batch!.id}/finalize`, {});
  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();

  const flow = page.getByRole("region", { name: "Production flow" });

  await expect(flow).toBeVisible();
  await expect(page.getByRole("region", { name: "Where pieces are now" })).toContainText("In the godown");
  await expect(page.getByRole("region", { name: "Needs attention" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Production cost" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Recent activity" })).toBeVisible();

  // Exact numbers in a table, and a series can be hidden.
  await flow.getByRole("radio", { name: "Table" }).click();
  await expect(flow.getByRole("table")).toBeVisible();
  await flow.getByRole("button", { name: /^Cut/ }).click();
  await expect(flow.getByRole("button", { name: /^Cut/ })).toHaveAttribute("aria-pressed", "false");

  await page.getByRole("radio", { name: "This year" }).click();
  await expect(page).toHaveURL(/period=year/);
  await page.getByRole("radio", { name: "Custom" }).click();
  await expect(page.getByLabel("From")).toBeVisible();
});
