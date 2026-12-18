import { expect, test } from "@playwright/test";

import { login } from "./helpers";

test("delete a cutting with later work: shows what depends on it, then undoes everything together", async ({ page }) => {
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  // UNDO-LOT: 20 kg cut into 10 S, issued to one karigar, 10 received, 4 packed without packing pay.
  const ids = await page.evaluate(async () => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    // The seeded bodies differ per call; each read names the fields it uses.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const post = async (url: string, body: object): Promise<any> => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
      return ((await res.json()) as { data: unknown }).data;
    };
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
    const fabric = (
      await post("/api/v1/fabrics/inwards", { fabricName: "Undo Jersey", unit: "KG", inwardDate: today, quantity: 30, rate: 400 })
    ).inward.fabric;
    const person = async (name: string, category: string) =>
      (await post("/api/v1/karigars", { name, category, payMode: "PER_PIECE", payRate: 0 })).karigar.id as string;
    const cutter = await person("Undo Cutter", "CUTTING_MASTER");
    const tailor = await person("Undo Tailor", "KARIGAR");
    const created = await post("/api/v1/production-lots", {
      lotNumber: "UNDO-LOT",
      article: { name: "Undo Tee" },
      fabricId: fabric.id,
      productionDate: today,
      targetQuantity: null,
      cutting: {
        cuttingMasterId: cutter,
        cuttingDate: today,
        marker: { measuredPalaKg: "2", weightSource: "MEASURED", repetitionsPerLayer: 1 },
        sizes: [{ label: "S", piecesPerPala: 1 }],
        colours: [{ name: "Red", rolls: [{ issuedKg: "20" }] }],
      },
    });
    await post(`/api/v1/cutting-batches/${created.batch.id}/finalize`, {});
    const issue = (
      await post("/api/v1/stitching/issues", {
        lotId: created.lot.id,
        operation: "Full stitching",
        rate: 10,
        issueDate: today,
        teams: [{ karigarId: tailor, lines: [{ sizeLabel: "S", quantity: 10 }] }],
      })
    ).issues[0];
    await post(`/api/v1/stitching/issues/${issue.id}/receipts`, {
      receiptDate: today,
      lines: [{ issueLineId: issue.lines[0].id, good: 10, rework: 0, reject: 0 }],
    });
    await post("/api/v1/packing/entries", {
      lotId: created.lot.id,
      payMode: "UNASSIGNED",
      packDate: today,
      lines: [{ sizeLabel: "S", quantity: 4 }],
    });

    return { batchId: created.batch.id as string, fabricId: fabric.id as string, issueId: issue.id as string };
  });

  // The issue alone cannot go: its receipt is named, and the link opens that issue.
  await page.goto(`/stitching?issue=${ids.issueId}`);
  const sheet = page.getByRole("dialog", { name: /UNDO-LOT · Undo Tee/ });
  await sheet.getByRole("button", { name: /^More actions for SI-\d{4}$/ }).click();
  await page.getByRole("menuitem", { name: "Delete issue" }).click();
  const blocked = page.getByRole("dialog", { name: "Can't delete yet" });
  await expect(blocked.getByRole("link", { name: /SR-\d{4}/ })).toBeVisible();
  await blocked.getByRole("button", { name: "Close" }).first().click();

  // From the cutting: everything built on it, deleted together after typing its number.
  await page.goto(`/cutting/${ids.batchId}`);
  const number = (await page.getByRole("heading", { name: /^CUT-\d{4}$/ }).textContent())!;
  await page.getByRole("button", { name: "Delete cutting" }).click();
  const cantYet = page.getByRole("dialog", { name: "Can't delete yet" });
  await expect(cantYet.getByRole("link", { name: /SI-\d{4}/ })).toBeVisible();
  await cantYet.getByRole("button", { name: "Undo everything…" }).click();

  const undo = page.getByRole("dialog", { name: new RegExp(`Undo .*${number}.* and 3 entries built on it`) });
  await expect(undo.getByRole("link")).toHaveCount(4);
  await expect(undo).toContainText("Stitching pay falls by Rs 100.00");
  const confirm = undo.getByRole("button", { name: "Undo everything" });
  await expect(confirm).toBeDisabled();
  await undo.getByLabel(`Type ${number} to confirm`).fill(number);
  await confirm.click();
  await expect(page.getByText(`${number} and 3 linked entries deleted.`)).toBeVisible();
  await expect(page.getByText("This cutting was deleted")).toBeVisible();

  // Nothing is left behind: the fabric is whole again and the issue shows as deleted.
  await page.goto(`/fabric/${ids.fabricId}`);
  await expect(page.getByText("30 kg").first()).toBeVisible();
  await page.goto(`/stitching?issue=${ids.issueId}`);
  await expect(page.getByRole("dialog", { name: /UNDO-LOT · Undo Tee/ })).toContainText("Deleted");
});

test("edit a finalized cutting: refused while stitching holds more, then corrected under the same number", async ({ page }) => {
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  // EDIT-LOT: 20 kg cut into 10 S at 2 kg a Pala; 4 of them are with a karigar.
  const ids = await page.evaluate(async () => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    // The seeded bodies differ per call; each read names the fields it uses.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const post = async (url: string, body: object): Promise<any> => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
      return ((await res.json()) as { data: unknown }).data;
    };
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
    const fabric = (
      await post("/api/v1/fabrics/inwards", { fabricName: "Edit Jersey", unit: "KG", inwardDate: today, quantity: 30, rate: 400 })
    ).inward.fabric;
    const person = async (name: string, category: string) =>
      (await post("/api/v1/karigars", { name, category, payMode: "PER_PIECE", payRate: 0 })).karigar.id as string;
    const cutter = await person("Edit Cutter", "CUTTING_MASTER");
    const tailor = await person("Edit Tailor", "KARIGAR");
    const created = await post("/api/v1/production-lots", {
      lotNumber: "EDIT-LOT",
      article: { name: "Edit Tee" },
      fabricId: fabric.id,
      productionDate: today,
      targetQuantity: null,
      cutting: {
        cuttingMasterId: cutter,
        cuttingDate: today,
        marker: { measuredPalaKg: "2", weightSource: "MEASURED", repetitionsPerLayer: 1 },
        sizes: [{ label: "S", piecesPerPala: 1 }],
        colours: [{ name: "Red", rolls: [{ issuedKg: "20" }] }],
      },
    });
    await post(`/api/v1/cutting-batches/${created.batch.id}/finalize`, {});
    await post("/api/v1/stitching/issues", {
      lotId: created.lot.id,
      operation: "Full stitching",
      rate: 10,
      issueDate: today,
      teams: [{ karigarId: tailor, lines: [{ sizeLabel: "S", quantity: 4 }] }],
    });

    return { batchId: created.batch.id as string, fabricId: fabric.id as string };
  });

  await page.goto(`/cutting/${ids.batchId}`);
  const number = (await page.getByRole("heading", { name: /^CUT-\d{4}$/ }).textContent())!;
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("heading", { name: `Edit ${number}` })).toBeVisible();

  // 6 kg would leave 3 pieces, but 4 are in stitching: refused, naming the issue.
  await page.getByLabel("Issued kg, Red").fill("6");
  await page.getByRole("button", { name: "Save changes" }).first().click();
  const review = page.getByRole("dialog", { name: `Save changes to ${number}?` });
  await expect(review.getByRole("row", { name: /Pieces/ })).toContainText(/10\s*3/);
  await review.getByRole("button", { name: "Save changes" }).click();
  const blocked = page.getByRole("dialog").filter({ hasText: "Red S (4 in stitching, 3 after this change)" });
  await expect(blocked.getByRole("link", { name: /SI-\d{4}/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // 24 kg: 12 pieces. Saved as the same number; the 4 in stitching stay there.
  await page.getByLabel("Issued kg, Red").fill("24");
  await page.getByRole("button", { name: "Save changes" }).first().click();
  await expect(review.getByRole("row", { name: /Pieces/ })).toContainText(/10\s*12/);
  await review.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(`${number} corrected: 12 pieces cut.`)).toBeVisible();
  await expect(page).not.toHaveURL(new RegExp(ids.batchId));
  await expect(page.getByRole("heading", { name: number })).toBeVisible();
  await expect(page.getByText("8 for stitching").first()).toBeVisible();

  // The earlier version stays reachable and points at the current one; the list shows one row.
  await page.goto(`/cutting/${ids.batchId}`);
  await expect(page.getByText("This is an earlier version of this cutting")).toBeVisible();
  await page.getByRole("link", { name: `Open the current ${number}` }).click();
  await expect(page).not.toHaveURL(new RegExp(ids.batchId));
  await page.goto("/cutting?lot=EDIT-LOT");
  await expect(page.getByRole("row", { name: /EDIT-LOT/ })).toHaveCount(1);
  await page.getByRole("radio", { name: "Deleted" }).click();
  await expect(page).toHaveURL(/deleted=true/);
  await expect(page.getByRole("row", { name: /EDIT-LOT/ })).toHaveCount(0);

  await page.goto(`/fabric/${ids.fabricId}`);
  await expect(page.getByText("6 kg").first()).toBeVisible();
});

test("edit a stitching issue and its receipt: pieces and pay are corrected under the same numbers", async ({ page }) => {
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  // FIX-LOT: 20 kg cut into 10 S; 6 issued to one karigar at Rs 10, 4 received Good.
  const issueId = await page.evaluate(async () => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    // The seeded bodies differ per call; each read names the fields it uses.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const post = async (url: string, body: object): Promise<any> => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
      return ((await res.json()) as { data: unknown }).data;
    };
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
    const fabric = (
      await post("/api/v1/fabrics/inwards", { fabricName: "Fix Jersey", unit: "KG", inwardDate: today, quantity: 30, rate: 400 })
    ).inward.fabric;
    const person = async (name: string, category: string) =>
      (await post("/api/v1/karigars", { name, category, payMode: "PER_PIECE", payRate: 0 })).karigar.id as string;
    const cutter = await person("Fix Cutter", "CUTTING_MASTER");
    const tailor = await person("Fix Tailor", "KARIGAR");
    const created = await post("/api/v1/production-lots", {
      lotNumber: "FIX-LOT",
      article: { name: "Fix Tee" },
      fabricId: fabric.id,
      productionDate: today,
      targetQuantity: null,
      cutting: {
        cuttingMasterId: cutter,
        cuttingDate: today,
        marker: { measuredPalaKg: "2", weightSource: "MEASURED", repetitionsPerLayer: 1 },
        sizes: [{ label: "S", piecesPerPala: 1 }],
        colours: [{ name: "Red", rolls: [{ issuedKg: "20" }] }],
      },
    });
    await post(`/api/v1/cutting-batches/${created.batch.id}/finalize`, {});
    const issue = (
      await post("/api/v1/stitching/issues", {
        lotId: created.lot.id,
        operation: "Full stitching",
        rate: 10,
        issueDate: today,
        teams: [{ karigarId: tailor, lines: [{ sizeLabel: "S", quantity: 6 }] }],
      })
    ).issues[0];
    await post(`/api/v1/stitching/issues/${issue.id}/receipts`, {
      receiptDate: today,
      lines: [{ issueLineId: issue.lines[0].id, good: 4, rework: 0, reject: 0 }],
    });

    return issue.id as string;
  });

  await page.goto(`/stitching?issue=${issueId}`);
  const sheet = page.getByRole("dialog", { name: /FIX-LOT · Fix Tee/ });

  // The issue: fewer than came back is refused on the spot; 8 is taken from what is waiting.
  // Correcting lives in the sheet's ⋯ menu (and the list's row menu), not as a row of buttons.
  await sheet.getByRole("button", { name: /^More actions for SI-\d{4}$/ }).click();
  await page.getByRole("menuitem", { name: "Edit issue" }).click();
  const editIssue = page.getByRole("dialog", { name: /^Edit SI-\d{4}$/ });
  // Pieces are back, so who did the work is fixed; the rate is changed here too, with its reason.
  await expect(editIssue).toContainText(/Fix Tailor · fixed, because 4 pieces have come back/);
  await editIssue.getByLabel("Rate per piece").fill("12");
  await editIssue.getByRole("button", { name: "Save changes" }).click();
  await expect(editIssue.getByText("Say why the rate changed (at least 3 characters).")).toBeVisible();
  await expect(editIssue).toContainText(/4 pieces already paid: \+Rs 8\.00 more pay/);
  await editIssue.getByLabel("Rate per piece").fill("10");
  await editIssue.getByLabel("Work", { exact: true }).fill("Hemming");
  await editIssue.getByLabel(/^Issued, /).fill("3");
  await editIssue.getByRole("button", { name: "Save changes" }).click();
  await expect(editIssue.getByText("4 have already come back.")).toBeVisible();
  await editIssue.getByLabel(/^Issued, /).fill("8");
  await editIssue.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/SI-\d{4} updated\./)).toBeVisible();
  await expect(sheet.getByText("Hemming by Fix Tailor")).toBeVisible();

  // The receipt: comes prefilled; 4 Good corrected to 7 keeps its number and pays the difference once.
  await sheet.getByRole("button", { name: /^Actions for SR-\d{4}$/ }).click();
  await page.getByRole("menuitem", { name: "Edit receipt" }).click();
  const editReceipt = page.getByRole("dialog", { name: /^Edit SR-\d{4}$/ });
  const good = editReceipt.getByLabel(/^Good, /);
  await expect(good).toHaveValue("4");
  await good.fill("7");
  await editReceipt.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/SR-\d{4} corrected: 7 pcs Good\./)).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Receipts 1" })).toBeVisible();
  await expect(sheet.getByText("7 Good").first()).toBeVisible();
  await expect(sheet.getByText("Paid Rs 70.00: Fix Tailor Rs 70.00")).toBeVisible();
});

test("cut from wastage: 40 ties from an offcut, 35 issued, 5 waiting, traced in Stock & Ledger", async ({ page }) => {
  await page.goto("/login");
  await login(page, "owner@garment.test");
  await expect(page).toHaveURL(/\/dashboard$/);

  // SCRAP-LOT: 20.5 kg issued, 10 Pala of 2 kg cut, so half a kilogram is left over as an offcut.
  const seeded = await page.evaluate(async () => {
    const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
    // The seeded bodies differ per call; each read names the fields it uses.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const post = async (url: string, body: object): Promise<any> => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
      return ((await res.json()) as { data: unknown }).data;
    };
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" }).format(new Date());
    const fabric = (
      await post("/api/v1/fabrics/inwards", { fabricName: "Scrap Jersey", unit: "KG", inwardDate: today, quantity: 30, rate: 400 })
    ).inward.fabric;
    const person = async (name: string, category: string) =>
      (await post("/api/v1/karigars", { name, category, payMode: "PER_PIECE", payRate: 0 })).karigar.id as string;
    const cutter = await person("Tie Cutter", "CUTTING_MASTER");
    const tailor = await person("Tie Tailor", "KARIGAR");
    const created = await post("/api/v1/production-lots", {
      lotNumber: "SCRAP-LOT",
      article: { name: "Scrap Tee" },
      fabricId: fabric.id,
      productionDate: today,
      targetQuantity: null,
      cutting: {
        cuttingMasterId: cutter,
        cuttingDate: today,
        marker: { measuredPalaKg: "2", weightSource: "MEASURED", repetitionsPerLayer: 1 },
        sizes: [{ label: "S", piecesPerPala: 1 }],
        colours: [{ name: "Maroon", rolls: [{ issuedKg: "20.5" }] }],
      },
    });
    await post(`/api/v1/cutting-batches/${created.batch.id}/finalize`, {});
    const stock = async () =>
      ((await (await fetch(`/api/v1/fabrics/${fabric.id}`)).json()) as { data: { fabric: { balance: number } } }).data.fabric.balance;

    return { tailor, today, fabricId: fabric.id as string, stock: await stock() };
  });

  // Cutting: the offcut is picked from the list; only counted pieces are typed.
  await page.goto("/cutting");
  await page.getByRole("button", { name: "Cut from wastage" }).click();
  const form = page.getByRole("dialog", { name: "Cut from wastage" });
  await form.getByLabel("Search listed wastage").fill("Maroon");
  await form.getByRole("option", { name: /Scrap Jersey · Maroon/ }).click();
  await expect(form).toContainText(/From: Scrap Jersey · CUT-\d{4} · SCRAP-LOT · Maroon/);
  // Nothing typed yet: each missing answer is named, nothing is saved.
  await form.getByRole("button", { name: "Save cutting" }).click();
  await expect(form).toContainText("Enter the item, e.g. Tie.");
  await form.getByLabel("Item").fill("Tie");
  await form.getByLabel("Lot number").fill("TIE-E2E");
  await form.getByLabel("Cutting master").click();
  await page.getByRole("option", { name: /Tie Cutter/ }).click();
  await form.getByLabel("Size, row 1").fill("Free");
  await form.getByLabel("Pieces, row 1").fill("40");
  await form.getByRole("button", { name: "Save cutting" }).click();

  await expect(page).toHaveURL(/\/cutting\/[0-9a-f-]{36}$/);
  await expect(page.getByText(/TIE-E2E: 40 pieces cut from wastage/)).toBeVisible();
  // The cutting names its source and shows no Thaan, Pala or reconciliation; it cannot be edited.
  await expect(page.getByText("No fabric taken from the store")).toBeVisible();
  await expect(page.getByRole("link", { name: /Scrap Jersey · CUT-\d{4} · SCRAP-LOT · Maroon/ })).toBeVisible();
  await expect(page.locator("#cutting-reconciliation")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);

  // 35 of the 40 go to stitching like any other pieces; 5 stay waiting. The store is untouched.
  const batchId = page.url().split("/").pop()!;
  const after = await page.evaluate(
    async ({ batchId, tailor, today, fabricId }) => {
      const csrf = ((await (await fetch("/api/v1/auth/csrf")).json()) as { data: { csrfToken: string } }).data.csrfToken;
      const batch = (
        (await (await fetch(`/api/v1/cutting-batches/${batchId}`)).json()) as {
          data: { batch: { lot: { id: string }; outputs: { available: number }[] } };
        }
      ).data.batch;
      const issued = await fetch("/api/v1/stitching/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          lotId: batch.lot.id,
          operation: "Full stitching",
          rate: 5,
          issueDate: today,
          teams: [{ karigarId: tailor, lines: [{ sizeLabel: "Free", quantity: 35 }] }],
        }),
      });
      const again = (
        (await (await fetch(`/api/v1/cutting-batches/${batchId}`)).json()) as {
          data: { batch: { outputs: { available: number }[] } };
        }
      ).data.batch;
      const stock = ((await (await fetch(`/api/v1/fabrics/${fabricId}`)).json()) as { data: { fabric: { balance: number } } })
        .data.fabric.balance;

      return { status: issued.status, waiting: again.outputs.reduce((sum, output) => sum + output.available, 0), stock };
    },
    { batchId, tailor: seeded.tailor, today: seeded.today, fabricId: seeded.fabricId },
  );
  expect(after).toEqual({ status: 201, waiting: 5, stock: seeded.stock });

  // Stock & Ledger → Wastage: the offcut with its estimate and what was made from it.
  await page.goto("/fabric/ledger?view=wastage");
  const register = page.getByRole("region", { name: "Wastage register" });
  await expect(register.getByRole("columnheader", { name: "Estimated" })).toBeVisible();
  const row = register.getByRole("row", { name: /Scrap Jersey · Maroon/ });
  await expect(row).toContainText("≈ 0.500 kg");
  await expect(row).toContainText(/CUT-\d{4} Tie · 40 pcs · TIE-E2E/);
  await expect(row).toContainText("Available");
  // Used up is a mark someone sets; the weight is never worked down by reuse.
  await row.getByRole("button", { name: /^Mark used up/ }).click();
  await expect(row).toContainText("Used up");
  await expect(row).toContainText("≈ 0.500 kg");
  await row.getByRole("button", { name: /^Mark available/ }).click();
  await expect(row).toContainText("Available");

  // Stitching's wastage form: scrap that is on no list is attributed to a fabric added on the spot,
  // and what was already typed stays.
  await page.goto("/stitching?tab=wastage");
  await page.getByRole("button", { name: "Make from wastage" }).first().click();
  const direct = page.getByRole("dialog", { name: "Make from wastage" });
  await direct.getByLabel("Notes").fill("Floor sweepings");
  await direct.getByRole("radio", { name: "All fabrics" }).click();
  await direct.getByLabel("Search all fabrics").fill("Floor Scrap");
  await direct.getByRole("button", { name: /Add fabric “Floor Scrap”/ }).click();
  await direct.getByRole("button", { name: "Add fabric", exact: true }).click();
  await expect(direct).toContainText("From: Floor Scrap (scrap, not listed)");
  await expect(direct.getByLabel("Notes")).toHaveValue("Floor sweepings");
});
