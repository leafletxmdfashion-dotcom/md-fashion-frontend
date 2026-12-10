import { screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { authKeys } from "@/features/auth/api/auth.keys";
import type { CurrentUser, Permission } from "@/features/auth/types/auth.types";
import { api, ApiError } from "@/lib/api-client";
import { renderWithClient } from "@/test/render";

import type { SeasonView } from "./season-context";
import { NeedsSeason, SeasonGateProvider, useSeasonAction } from "./season-gate";
import { SEASONS_KEY, type Season, type SeasonList } from "./seasons.api";

let view: SeasonView;
vi.mock("./season-context", () => ({ useSeason: () => view }));

const ENDED: Season = {
  id: "s1",
  number: 1,
  name: "Kartik 2083",
  status: "CLOSED",
  startDate: "2026-11-01",
  endDate: "2026-12-05",
  days: 35,
  notes: null,
  startedBy: "Olivia Owner",
  startedAt: "2026-11-01T00:00:00Z",
  closedBy: "Olivia Owner",
  closedAt: "2026-12-05T00:00:00Z",
  figures: null,
};
const OPEN: Season = { ...ENDED, id: "s2", number: 2, name: "Mangsir 2083", status: "OPEN", endDate: null };

function seasonView(seasons: Season[]): SeasonView {
  const current = seasons.find((season) => season.status === "OPEN") ?? null;
  const season = current ?? seasons[0] ?? null;

  return {
    seasons,
    loaded: true,
    current,
    season,
    all: false,
    archive: season?.status === "CLOSED",
    range: null,
    choose: vi.fn(),
  };
}

function seasonList(seasons: Season[]): SeasonList {
  const last = seasons.find((season) => season.status === "CLOSED") ?? null;

  return {
    seasons,
    current: seasons.find((season) => season.status === "OPEN") ?? null,
    next: {
      earliestStart: last?.endDate ?? null,
      suggestedStart: last?.endDate ?? "2026-12-10",
      firstPosting: null,
      lastName: last?.name ?? null,
    },
  };
}

const ADMIN: Permission[] = ["seasons.view", "seasons.manage", "fabric.inward"];

function user(permissions: Permission[]): CurrentUser {
  return {
    id: "u1",
    email: "owner@garment.test",
    phone: null,
    name: "Olivia Owner",
    status: "ACTIVE",
    role: { key: "OWNER", name: "Owner" },
    permissions,
    mustChangePassword: false,
    karigarId: null,
    calendar: "AD",
    session: { expiresAt: "2099-01-01T00:00:00Z", idleTimeoutMinutes: 120 },
  } as CurrentUser;
}

// Every request the browser would send; a write refused by the gate never gets here.
const sent: string[] = [];
const writesSent = () => sent.filter((request) => !request.startsWith("get "));
let refuseWrites = false;
// What GET /seasons answers when the gate re-reads the seasons.
let listing: SeasonList;

beforeEach(() => {
  sent.length = 0;
  refuseWrites = false;
  api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
    sent.push(`${config.method} ${config.url}`);

    const response = (status: number, data: unknown): AxiosResponse => ({
      data,
      status,
      statusText: String(status),
      headers: {},
      config,
    });

    if (config.url === "/auth/csrf") return response(200, { success: true, data: { csrfToken: "token" } });

    if (config.method === "get" && config.url === "/seasons") return response(200, { success: true, data: listing });

    if (refuseWrites && config.method !== "get") {
      const body = {
        success: false,
        error: { code: "SEASON_NOT_OPEN", message: "No season is open. Start the next season on the Seasons page first." },
      };

      throw new AxiosError("Conflict", "ERR_BAD_REQUEST", config, null, response(409, body));
    }

    return response(200, { success: true, data: {} });
  };
});

afterEach(() => {
  api.defaults.adapter = undefined;
});

function renderGate(seasons: Season[], permissions: Permission[], ui: React.ReactElement) {
  view = seasonView(seasons);
  listing = seasonList(seasons);

  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

  client.setQueryData(authKeys.me(), user(permissions));
  client.setQueryData(SEASONS_KEY, listing);

  return renderWithClient(<SeasonGateProvider>{ui}</SeasonGateProvider>, client);
}

function AddButton({ onAdd }: { onAdd: () => void }) {
  return (
    <NeedsSeason>
      <button type="button" onClick={onAdd}>
        Add purchase
      </button>
    </NeedsSeason>
  );
}

function RowAction({ onRun }: { onRun: () => void }) {
  const seasonAction = useSeasonAction();

  return (
    <button type="button" onClick={() => seasonAction(onRun)}>
      Record payment
    </button>
  );
}

describe("season gate", () => {
  it("lets work through while a season is open", async () => {
    const onAdd = vi.fn();
    const onRun = vi.fn();

    renderGate(
      [OPEN, ENDED],
      ADMIN,
      <>
        <AddButton onAdd={onAdd} />
        <RowAction onRun={onRun} />
      </>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Add purchase" }));
    await userEvent.click(screen.getByRole("button", { name: "Record payment" }));
    await api.post("/fabrics/inwards", {});

    expect(onAdd).toHaveBeenCalledOnce();
    expect(onRun).toHaveBeenCalledOnce();
    expect(sent).toContain("post /fabrics/inwards");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks to start the next season instead of opening the form when none is open", async () => {
    const onAdd = vi.fn();

    renderGate([ENDED], ADMIN, <AddButton onAdd={onAdd} />);
    await userEvent.click(screen.getByRole("button", { name: "Add purchase" }));

    const dialog = await screen.findByRole("dialog");

    expect(onAdd).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent("Start the next season");
    expect(dialog).toHaveTextContent("Kartik 2083 ended on 5 Dec 2026");
    expect(screen.getByLabelText("Season name")).toHaveValue("Kartik 2084");
    expect(screen.getByRole("button", { name: "Start season and continue" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Not now" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("holds row actions too, until a season is open", async () => {
    const onRun = vi.fn();

    renderGate([ENDED], ADMIN, <RowAction onRun={onRun} />);
    await userEvent.click(screen.getByRole("button", { name: "Record payment" }));

    expect(await screen.findByRole("dialog")).toHaveTextContent("Start the next season");
    expect(onRun).not.toHaveBeenCalled();
  });

  it("refuses season work in the browser, before anything is sent, and explains", async () => {
    renderGate([ENDED], ADMIN, <p>Page</p>);

    const refused = await api.post("/fabrics/inwards", {}).catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(ApiError);
    expect(refused).toMatchObject({ status: 409, code: "SEASON_NOT_OPEN" });
    // Nothing written (the gate only re-reads the seasons, in case one started elsewhere).
    expect(writesSent()).toEqual([]);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Nothing was saved");

    // Things outside a season (the profile, people, settings) still work.
    await api.patch("/auth/me", {});

    expect(sent).toContain("patch /auth/me");
  });

  it("explains a refusal from the API (a season ended elsewhere)", async () => {
    renderGate([OPEN, ENDED], ADMIN, <p>Page</p>);
    refuseWrites = true;

    await expect(api.post("/payments/entries", {})).rejects.toMatchObject({ code: "SEASON_NOT_OPEN" });
    expect(await screen.findByRole("dialog")).toHaveTextContent("Nothing was saved");
  });

  it("offers the first season on a new database", async () => {
    const onAdd = vi.fn();

    renderGate([], ADMIN, <AddButton onAdd={onAdd} />);
    await userEvent.click(screen.getByRole("button", { name: "Add purchase" }));

    const dialog = await screen.findByRole("dialog");

    expect(dialog).toHaveTextContent("Start your first season");
    expect(dialog).toHaveTextContent("Start your first one to begin adding work");
    expect(onAdd).not.toHaveBeenCalled();
    await expect(api.post("/production-lots", {})).rejects.toMatchObject({ code: "SEASON_NOT_OPEN" });
    // Nothing written (the gate only re-reads the seasons, in case one started elsewhere).
    expect(writesSent()).toEqual([]);
  });

  it("tells someone who cannot start a season who can", async () => {
    const onAdd = vi.fn();

    renderGate([ENDED], ["seasons.view", "fabric.inward"], <AddButton onAdd={onAdd} />);
    await userEvent.click(screen.getByRole("button", { name: "Add purchase" }));

    const dialog = await screen.findByRole("dialog");

    expect(dialog).toHaveTextContent("No season is open");
    expect(dialog).toHaveTextContent("Ask an owner or admin to start it, then try again.");
    expect(screen.queryByLabelText("Season name")).not.toBeInTheDocument();
    expect(onAdd).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Got it" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("waits for the seasons before deciding anything", async () => {
    const onAdd = vi.fn();

    view = { ...seasonView([]), loaded: false };
    renderWithClient(
      <SeasonGateProvider>
        <AddButton onAdd={onAdd} />
      </SeasonGateProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add purchase" }));

    expect(onAdd).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
