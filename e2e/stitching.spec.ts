import { expect, test } from "@playwright/test";

import { login } from "./helpers";

test("Jogadi team, issue cut pieces, receive Good/Rework/Reject, pay the team and fix rework", async ({ page }) => {
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  // A finalized cutting of ST-LOT: Black S10 M20 (2 kg Pala of 1 S + 2 M, 20.5 kg → 10 Pala).
  await page.evaluate(async () => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    const post = async (url: string, body: object) => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
      return (await res.json()) as { data: Record<string, { id: string; fabric: { id: string } }> };
    };
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
    const fabric = (
      await post("/api/v1/fabrics/inwards", {
        fabricName: "Stitch Jersey",
        unit: "KG",
        inwardDate: today,
        quantity: 50,
        rate: 400,
      })
    ).data.inward!.fabric;
    const cutter = (
      await post("/api/v1/karigars", {
        name: "Kiran Cutter",
        category: "CUTTING_MASTER",
        payMode: "PER_PIECE",
        payRate: 0,
      })
    ).data.karigar!;
    await post("/api/v1/karigars", { name: "Asha Tailor", category: "KARIGAR", payMode: "PER_PIECE", payRate: 0 });
    await post("/api/v1/karigars", { name: "Bina Tailor", category: "KARIGAR", payMode: "PER_PIECE", payRate: 0 });
    const created = await post("/api/v1/production-lots", {
      lotNumber: "ST-LOT",
      article: { name: "Stitch Tee" },
      fabricId: fabric.id,
      productionDate: today,
      targetQuantity: null,
      cutting: {
        cuttingMasterId: cutter.id,
        cuttingDate: today,
        marker: { measuredPalaKg: "2", weightSource: "MEASURED", repetitionsPerLayer: 1 },
        sizes: [
          { label: "S", piecesPerPala: 1 },
          { label: "M", piecesPerPala: 2 },
        ],
        colours: [{ name: "Black", rolls: [{ issuedKg: "20.5" }] }],
      },
    });
    await post(`/api/v1/cutting-batches/${created.data.batch!.id}/finalize`, {});
  });

  // 1 · A Jogadi team of two, splitting equally.
  await page.goto("/teams");
  await page.getByRole("button", { name: "New team" }).first().click();
  const teamForm = page.getByRole("dialog", { name: "New team" });
  await expect(teamForm.getByRole("radio", { name: /Jogadi/ })).toHaveAttribute("aria-checked", "true");
  await teamForm.getByLabel("Team name").fill("Asha Jogadi");
  await teamForm.getByLabel("Add a member").fill("Asha");
  await page.getByRole("option", { name: /Asha Tailor/ }).click();
  await teamForm.getByLabel("Add a member").fill("Bina");
  await page.getByRole("option", { name: /Bina Tailor/ }).click();
  await expect(teamForm.getByRole("list", { name: "Members" })).toContainText("Bina Tailor");
  await teamForm.getByRole("button", { name: "Create team" }).click();
  await expect(page.getByText(/Asha Jogadi \(JG-\d{3}\) created/)).toBeVisible();

  // 2 · Issue all waiting pieces of the lot, at Rs 10 a piece.
  await page.goto("/stitching");
  await page.getByRole("button", { name: "Issue to Jogadi" }).click();
  const issueForm = page.getByRole("dialog", { name: "Issue to Jogadi" });
  await issueForm.getByLabel("Lot").click();
  await page.getByRole("option", { name: /ST-LOT/ }).click();
  await issueForm.getByLabel("Saved team or workers").click();
  await page.getByRole("option", { name: /Asha Jogadi/ }).click();
  await issueForm.getByLabel("Rate per piece").fill("10");
  await issueForm.getByLabel("Issue Size M").fill("25");
  await issueForm.getByRole("button", { name: "Issue pieces" }).click();
  await expect(issueForm.getByText("5 more than waiting.")).toBeVisible();
  // The same button clears what was typed, then fills in everything waiting.
  await issueForm.getByRole("button", { name: "Clear all" }).click();
  await issueForm.getByRole("button", { name: "Issue all waiting" }).click();
  await expect(issueForm.getByText("30 pcs", { exact: true })).toBeVisible();
  await issueForm.getByRole("button", { name: "Issue pieces" }).click();
  await expect(page.getByText(/SI-\d{4}: 30 pcs issued to Asha Jogadi/)).toBeVisible();

  // The issue opens; receive 9 S Good + 1 rejected, 18 M Good + 2 rework.
  const sheet = page.getByRole("dialog").filter({ hasText: "Team when issued" });
  await expect(sheet.getByRole("region", { name: "Team when issued" })).toContainText(/Asha Tailor\s*Bina Tailor/);
  await sheet.getByRole("button", { name: "Receive pieces" }).click();
  const receive = page.getByRole("dialog", { name: "Receive from Asha Jogadi" });
  await receive.getByLabel("Good, Size S").fill("9");
  await receive.getByLabel("Reject, Size S").fill("1");
  await receive.getByLabel("Good, Size M").fill("18");
  await receive.getByLabel("Rework, Size M").fill("2");
  await receive.getByRole("button", { name: "Record receipt" }).click();
  await expect(receive.getByText("Choose why.")).toBeVisible();
  await receive.getByLabel("Reject reason, Size S").click();
  await page.getByRole("option", { name: "Hole or tear" }).click();
  // 27 Good × Rs 10 = Rs 270, Rs 135 each.
  await expect(receive.getByText("Rs 270.00")).toBeVisible();
  await receive.getByRole("button", { name: "Record receipt" }).click();
  await expect(page.getByText(/SR-\d{4}: 27 pcs Good, 2 rework, 1 rejected/)).toBeVisible();
  await expect(sheet).toContainText("Asha Tailor Rs 135.00");
  await page.keyboard.press("Escape");

  // 3 · Rework: fix one, reject the other.
  await page.goto("/rework");
  const reworkRow = page.getByRole("row").filter({ hasText: "ST-LOT" });
  await expect(reworkRow).toContainText("Pending");
  await reworkRow.click();
  const result = page.getByRole("dialog").filter({ hasText: "Rework result" });
  await result.getByLabel("Fixed").fill("1");
  await result.getByLabel("Failed").fill("1");
  await result.getByLabel("Why they failed").click();
  await page.getByRole("option", { name: "Fabric defect" }).click();
  await result.getByRole("button", { name: "Save result" }).click();
  await expect(page.getByText(/RW-\d{4}: 1 fixed, 1 rejected/)).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "ST-LOT" })).toHaveCount(0);

  await page.getByRole("tab", { name: "Rejects" }).click();
  await expect(page.getByRole("row").filter({ hasText: "ST-LOT" }).filter({ hasText: "Hole or tear" })).toContainText(
    "1",
  );
  await expect(page.getByRole("row").filter({ hasText: "ST-LOT" }).filter({ hasText: "Fabric defect" })).toContainText(
    "1",
  );

  // 4 · Where the lot's pieces are: 30 cut, 28 Good, 2 rejected, nothing left with the team.
  await page.goto("/stitching");
  await page.getByRole("row").filter({ hasText: "ST-LOT" }).getByRole("button", { name: "Row actions" }).click();
  await page.getByRole("menuitem", { name: /Where ST-LOT.s pieces are/ }).click();
  const balance = page.getByRole("region", { name: "ST-LOT balance" });
  await expect(balance).toContainText(/ready for packing\s*28/);
  // The same by size, in the panel itself; the list underneath is that lot's issues.
  const bySize = balance.getByRole("table", { name: "ST-LOT by size" });
  await expect(bySize.getByRole("row", { name: /Total/ })).toContainText(/30\s*0\s*0\s*28\s*0\s*2/);
  await balance.getByRole("button", { name: "Show all lots" }).click();
  await expect(balance).toHaveCount(0);

  // Karigar earnings include stitching: Rs 135 + Rs 5 rework each.
  await page.goto("/karigar");
  await expect(page.getByRole("row").filter({ hasText: "Asha Tailor" })).toContainText("140");
});

test("one lot divided between two Jogadi teams in a single issue", async ({ page }) => {
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  // A finalized cutting of DIV-LOT: Blue S10 M20 L10, and two teams.
  await page.evaluate(async () => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    const post = async (url: string, body: object) => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
      return (await res.json()) as { data: Record<string, { id: string; fabric: { id: string } }> };
    };
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
    const fabric = (
      await post("/api/v1/fabrics/inwards", {
        fabricName: "Divide Jersey",
        unit: "KG",
        inwardDate: today,
        quantity: 30,
        rate: 400,
      })
    ).data.inward!.fabric;
    const cutter = (
      await post("/api/v1/karigars", {
        name: "Div Cutter",
        category: "CUTTING_MASTER",
        payMode: "PER_PIECE",
        payRate: 0,
      })
    ).data.karigar!;
    const one = (
      await post("/api/v1/karigars", { name: "Gita Tailor", category: "KARIGAR", payMode: "PER_PIECE", payRate: 0 })
    ).data.karigar!;
    const two = (
      await post("/api/v1/karigars", { name: "Hira Tailor", category: "KARIGAR", payMode: "PER_PIECE", payRate: 0 })
    ).data.karigar!;
    await post("/api/v1/teams", { name: "Gita Jogadi", members: [{ karigarId: one.id }] });
    await post("/api/v1/teams", { name: "Hira Jogadi", members: [{ karigarId: two.id }] });
    const created = await post("/api/v1/production-lots", {
      lotNumber: "DIV-LOT",
      article: { name: "Divide Tee" },
      fabricId: fabric.id,
      productionDate: today,
      targetQuantity: null,
      cutting: {
        cuttingMasterId: cutter.id,
        cuttingDate: today,
        marker: { measuredPalaKg: "2", weightSource: "MEASURED", repetitionsPerLayer: 1 },
        sizes: [
          { label: "S", piecesPerPala: 1 },
          { label: "M", piecesPerPala: 2 },
          { label: "L", piecesPerPala: 1 },
        ],
        colours: [{ name: "Blue", rolls: [{ issuedKg: "20" }] }],
      },
    });
    await post(`/api/v1/cutting-batches/${created.data.batch!.id}/finalize`, {});
  });

  await page.goto("/stitching");
  await page.getByRole("button", { name: "Issue to Jogadi" }).click();
  const form = page.getByRole("dialog", { name: "Issue to Jogadi" });
  await form.getByLabel("Lot").click();
  await page.getByRole("option", { name: /DIV-LOT/ }).click();
  await form.getByLabel("Rate per piece").fill("8");
  await form.getByLabel("Saved team or workers").click();
  await page.getByRole("option", { name: /Gita Jogadi/ }).click();
  await form.getByRole("button", { name: "Divide between assignments" }).click();
  await form.getByLabel("Assignment 2", { exact: true }).click();
  await page.getByRole("option", { name: /Hira Jogadi/ }).click();

  // Divide all equally, then move 2 Blue M from Gita to Hira by hand.
  await form.getByRole("button", { name: "Divide all equally" }).click();
  await expect(form.getByLabel("Gita Jogadi, Size M")).toHaveValue("10");
  await form.getByLabel("Gita Jogadi, Size M").fill("8");
  await form.getByLabel("Hira Jogadi, Size M").fill("13");
  await expect(form.getByText("1 more than waiting.")).toHaveCount(0);
  await form.getByRole("button", { name: "Issue divided" }).click();
  await expect(form.getByText("1 more than waiting.")).toBeVisible();
  await form.getByLabel("Hira Jogadi, Size M").fill("12");
  await expect(form.getByRole("row", { name: /Each team gets/ })).toContainText(/18\s*22/);

  // Clear all empties every box; Divide all fills them again.
  await form.getByRole("button", { name: "Clear all" }).click();
  await expect(form.getByLabel("Gita Jogadi, Size S")).toHaveValue("");
  await form.getByRole("button", { name: "Divide all equally" }).click();
  await form.getByRole("button", { name: "Issue divided" }).click();
  await expect(page.getByText(/40 pcs divided 2 ways: SI-\d{4} Gita Jogadi, SI-\d{4} Hira Jogadi/)).toBeVisible();

  const rows = page.getByRole("row").filter({ hasText: "DIV-LOT" });
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Gita Jogadi" })).toContainText("20");
  await expect(rows.filter({ hasText: "Hira Jogadi" })).toContainText("20");
});

test("items made from wastage: listed item by item, each a lot issued to a karigar, and reversed", async ({ page }) => {
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.evaluate(async () => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    const res = await fetch("/api/v1/karigars", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({ name: "Wafa Tailor", category: "KARIGAR", payMode: "PER_PIECE", payRate: 0 }),
    });
    if (!res.ok) throw new Error(`karigar: ${res.status} ${await res.text()}`);
  });

  await page.goto("/stitching?tab=wastage");
  // Wastage is not weighed: no fabric or kilograms anywhere on the tab.
  await expect(page.getByRole("region", { name: "Wastage from cutting" })).toHaveCount(0);

  await page.getByRole("button", { name: "Make from wastage" }).first().click();
  const form = page.getByRole("dialog", { name: "Make from wastage" });
  // Still nothing weighed: the form may say which fabric the scrap was, never how much of it.
  await expect(form).not.toContainText(/\bkg\b|kilogram/i);
  const itemBox = await form.locator('[id^="wastage-item-"]').first().boundingBox();
  const rateBox = await form.getByLabel("Rate per piece, item 1").boundingBox();
  expect(itemBox && rateBox && Math.abs(itemBox.y - rateBox.y) < 3 && itemBox.x + itemBox.width <= rateBox.x).toBe(true);

  const item = async (card: number, name: string) => {
    await form.locator('[id^="wastage-item-"]').nth(card).click();
    await page.getByLabel("Search items", { exact: true }).fill(name);
    await page.getByLabel("Search items", { exact: true }).press("Enter");
  };

  // Item 1: chosen once, its sizes under it; Enter on the last pieces box adds the next size.
  await item(0, "Rib Baby Set");
  await form.getByLabel("Rate per piece, item 1").fill("12.50");
  await form.getByLabel("Size, item 1 row 1", { exact: true }).fill("20");
  await form.getByLabel("Pieces, item 1 row 1", { exact: true }).fill("6");
  await form.getByLabel("Size, item 1 row 2", { exact: true }).fill("22");
  await form.getByLabel("Pieces, item 1 row 2", { exact: true }).fill("4");
  await form.getByLabel("Pieces, item 1 row 2", { exact: true }).press("Enter");
  await expect(form.getByLabel("Size, item 1 row 3", { exact: true })).toBeFocused();
  await expect(form.getByRole("listitem").filter({ hasText: "10 pcs" }).first()).toBeVisible();

  // Item 2 in its own card.
  await form.getByRole("button", { name: "Add another item" }).click();
  await item(1, "Rib Kattu");
  await form.getByLabel("Rate per piece, item 2").fill("8");
  await form.getByLabel("Size, item 2 row 1", { exact: true }).fill("M");
  await form.getByLabel("Pieces, item 2 row 1", { exact: true }).fill("3");
  await expect(form).toContainText("13 pcs of 2 items to make");

  await form.locator("#wastage-team").click();
  await page.getByRole("radio", { name: /^Karigars/ }).click();
  await page.getByRole("option", { name: /Wafa Tailor/ }).click();
  const saved = page.waitForResponse((response) => response.url().endsWith("/wastage/entries") && response.request().method() === "POST");
  await form.getByRole("button", { name: "Make items" }).click();
  const savedBody = await (await saved).json();
  expect(savedBody.data.entries.map((entry: { issue: { rate: string } }) => entry.issue.rate)).toEqual(["12.50", "8.00"]);
  await expect(page.getByText(/13 pcs of 2 items made \(W-\d{4}, W-\d{4}\), issued to Wafa Tailor/)).toBeVisible();

  const entry = page.getByRole("dialog", { name: /WU-\d{4} · Rib Baby Set/ });
  await expect(entry).toContainText(/Made\s*10\s*Received\s*0\s*Good\s*0\s*Packed\s*0/);
  const lotNumber = /lot (W-\d{4})/.exec((await entry.textContent()) ?? "")![1]!;

  await entry.getByRole("button", { name: "Close" }).last().click();
  // Limit the summary to this test's worker; earlier flows may have made other items.
  await page.getByLabel("Search items made from wastage").fill("Wafa Tailor");
  await expect(page.getByRole("row", { name: /Rib Kattu/ })).toContainText("3 pcs");
  const made = page.getByRole("group", { name: "Made from wastage totals" });
  await expect(made).toContainText(/Pieces made\s*13/);
  await expect(made).toContainText(/Different items\s*2/);

  // Edit from the row menu: the rate was set per item, the pieces are corrected here (3 → 4 of M).
  const kattu = page.getByRole("row", { name: /Rib Kattu/ });
  await kattu.getByRole("button", { name: "Row actions" }).click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  const editEntry = page.getByRole("dialog", { name: /^Edit WU-\d{4}$/ });
  await expect(editEntry).toContainText("made from wastage");
  await editEntry.getByLabel(/^Issued, /).fill("4");
  await editEntry.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/WU-\d{4} updated\./)).toBeVisible();
  await expect(kattu).toContainText("4 pcs");
  await expect(made).toContainText(/Pieces made\s*14/);
  await expect(made).toContainText(/With teams\s*14/);

  // The quick views answer where the pieces are: nothing is back yet, so nothing waits to be packed.
  await page.getByRole("radio", { name: "To pack" }).click();
  await expect(page.getByRole("row", { name: /Rib Kattu/ })).toHaveCount(0);
  await page.getByRole("radio", { name: "With team" }).click();
  await expect(kattu).toBeVisible();
  await page.getByRole("radio", { name: "All", exact: true }).click();

  // Delete one: its lot is cancelled and its issue undone.
  await page.getByRole("row", { name: new RegExp(lotNumber) }).click();
  await entry.getByRole("button", { name: "Delete" }).click();
  const removing = page.getByRole("dialog", { name: /^Delete WU-\d{4}\?$/ });
  await expect(removing).toContainText(new RegExp(`Lot ${lotNumber} .* is cancelled`));
  await removing.getByRole("button", { name: "Delete entry" }).click();
  await expect(page.getByText(/WU-\d{4} deleted\. Its lot is cancelled and the issue undone\./)).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(lotNumber) })).toContainText("Deleted");

  await page.getByRole("tab", { name: "Issues" }).click();
  // The list is the live work: the undone issue is only under Status → Deleted.
  await page.getByLabel("Search stitching issues").fill(lotNumber);
  await expect(page.getByRole("row", { name: new RegExp(lotNumber) })).toHaveCount(0);
  await page.goto("/stitching?status=reversed");
  await page.getByLabel("Search stitching issues").fill(lotNumber);
  await expect(page.getByRole("row", { name: new RegExp(lotNumber) })).toContainText("Deleted");
  await page.goto("/stitching");

  const secondLot = savedBody.data.entries[1].lot.lotNumber as string;
  await page.getByLabel("Search stitching issues").fill(secondLot);
  await page.getByRole("row", { name: new RegExp(secondLot) }).click();
  const sheet = page.getByRole("dialog").filter({ hasText: "Receive pieces" });
  await sheet.getByRole("button", { name: "Receive pieces" }).click();
  const receive = page.getByRole("dialog", { name: "Receive from Wafa Tailor" });
  await receive.getByLabel("Good, Size M").fill("3");
  await expect(receive.getByText("Rs 24.00").first()).toBeVisible();
  await receive.getByRole("button", { name: "Record receipt" }).click();
  await expect(page.getByText(/SR-\d{4}: 3 pcs Good/)).toBeVisible();
});

test("workers chosen for one issue, and a receipt that leaves one out and adds another", async ({ page }) => {
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  // A finalized cutting of GRP-LOT: 10 S, and three karigars in no team.
  await page.evaluate(async () => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    const post = async (url: string, body: object) => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
      return (await res.json()) as { data: Record<string, { id: string; fabric: { id: string } }> };
    };
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
    const fabric = (
      await post("/api/v1/fabrics/inwards", {
        fabricName: "Group Jersey",
        unit: "KG",
        inwardDate: today,
        quantity: 30,
        rate: 400,
      })
    ).data.inward!.fabric;
    const cutter = (
      await post("/api/v1/karigars", {
        name: "Group Cutter",
        category: "CUTTING_MASTER",
        payMode: "PER_PIECE",
        payRate: 0,
      })
    ).data.karigar!;
    for (const name of ["Gopal Tailor", "Hema Tailor", "Indra Tailor"]) {
      await post("/api/v1/karigars", { name, category: "KARIGAR", payMode: "PER_PIECE", payRate: 0 });
    }
    const created = await post("/api/v1/production-lots", {
      lotNumber: "GRP-LOT",
      article: { name: "Group Tee" },
      fabricId: fabric.id,
      productionDate: today,
      targetQuantity: null,
      cutting: {
        cuttingMasterId: cutter.id,
        cuttingDate: today,
        marker: { measuredPalaKg: "2", weightSource: "MEASURED", repetitionsPerLayer: 1 },
        sizes: [{ label: "S", piecesPerPala: 1 }],
        colours: [{ name: "Red", rolls: [{ issuedKg: "20" }] }],
      },
    });
    await post(`/api/v1/cutting-batches/${created.data.batch!.id}/finalize`, {});
  });

  // Gopal and Hema take the lot together, without a team being saved.
  await page.goto("/stitching");
  await page.getByRole("button", { name: "Issue to Jogadi" }).click();
  const form = page.getByRole("dialog", { name: "Issue to Jogadi" });
  await form.getByLabel("Lot").click();
  await page.getByRole("option", { name: /GRP-LOT/ }).click();
  await form.getByLabel("Saved team or workers").click();
  await page.getByRole("radio", { name: /^Workers/ }).click();
  await page.getByRole("option", { name: /Gopal Tailor/ }).click();
  await page.getByRole("option", { name: /Hema Tailor/ }).click();
  await page.keyboard.press("Escape");
  await expect(form.getByText("2 workers, for this work only")).toBeVisible();
  await form.getByLabel("Rate per piece").fill("10");
  await form.getByRole("button", { name: "Issue all waiting" }).click();
  await form.getByRole("button", { name: "Issue pieces" }).click();
  await expect(page.getByText(/SI-\d{4}: 10 pcs issued to Gopal Tailor, Hema Tailor/)).toBeVisible();

  // All 10 come back; Hema was away and Indra helped: Rs 100 between Gopal and Indra.
  const sheet = page.getByRole("dialog").filter({ hasText: "Who does the work" });
  await sheet.getByRole("button", { name: "Receive pieces" }).click();
  const receive = page.getByRole("dialog", { name: /^Receive from/ });
  await receive.getByLabel("Good, Size S").fill("10");
  await receive.getByLabel("Pay Hema Tailor").uncheck();
  await receive.getByLabel("Add worker").click();
  await page.getByRole("option", { name: "Indra Tailor" }).click();
  await expect(receive.getByText("Rs 50.00")).toHaveCount(2);
  await receive.getByRole("button", { name: "Record receipt" }).click();
  await expect(page.getByText(/SR-\d{4}: 10 pcs Good/)).toBeVisible();
  await expect(sheet).toContainText("Gopal Tailor Rs 50.00");
  await expect(sheet).toContainText("Indra Tailor Rs 50.00");
  await expect(sheet).toContainText("Not paid for this receipt: Hema Tailor. Added for this receipt: Indra Tailor.");
  await page.keyboard.press("Escape");

  // The 10 Good pieces are packed without assigning pay: into the godown, nobody earns, no rate to set.
  await page.goto("/packing");
  await page.getByRole("row", { name: /GRP-LOT/ }).getByRole("button", { name: "Pack" }).click();
  const pack = page.getByRole("dialog", { name: "Pack pieces" });
  await pack.getByLabel("Pack without assigning pay").check();
  await expect(pack.getByLabel("Packed by")).toHaveCount(0);
  await expect(pack.getByLabel("Rate per piece")).toHaveCount(0);
  await pack.getByRole("button", { name: "Pack all waiting" }).click();
  await pack.getByRole("button", { name: "Record packing" }).click();
  await expect(page.getByText(/PK-\d{4}: 10 pcs packed with no packing pay/)).toBeVisible();
  await expect(page.getByRole("row", { name: /GRP-LOT/ })).toHaveCount(0);
  await page.goto("/packing?tab=entries");
  await expect(page.getByRole("row", { name: /GRP-LOT/ })).toContainText("No packing pay");
  await expect(page.getByRole("row", { name: /GRP-LOT/ })).not.toContainText("Pending");
});
