// API writes that post work dated in a season: what the season triggers guard in the database
// (purchases, stock moves, lots, cutting, stitching, rework, wastage, packing, godown, costs and
// ledger entries), and the actions on them (edit, reverse, set a rate, complete a lot).
// Mirrors md_backend/src/routes/index.ts. People, teams, roles, settings, renames and seasons
// themselves belong to no season and are never listed here.
const SEASON_WORK: readonly RegExp[] = [
  /^\/fabrics\/inwards(\/|$)/,
  /^\/fabrics\/[^/]+\/adjustments$/,
  /^\/production-lots(\/|$)/,
  // Every cutting write but the dry-run preview of an unsaved draft.
  /^\/cutting-batches\/(?!preview$)/,
  /^\/stitching\//,
  /^\/wastage\//,
  /^\/packing\//,
  /^\/godown\//,
  /^\/payments\/entries(\/|$)/,
  /^\/costing\//,
];

/** Whether this API write (path relative to /api/v1, no query) posts work into a season. */
export function postsSeasonWork(method: string, path: string): boolean {
  if (!["post", "put", "patch", "delete"].includes(method.toLowerCase())) return false;

  const clean = `/${path.split("?")[0]!.replace(/^\/+/, "")}`;

  return SEASON_WORK.some((pattern) => pattern.test(clean));
}
