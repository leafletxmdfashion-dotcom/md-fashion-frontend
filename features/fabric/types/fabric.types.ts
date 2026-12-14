export type FabricUnit = "KG" | "METER";
export type MovementType =
  "PURCHASE_IN" | "PURCHASE_REVERSAL" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT" | "CUTTING_ISSUE" | "CUTTING_RETURN";

export interface Fabric {
  id: string;
  code: string;
  name: string;
  unit: FabricUnit;
  lowStockThreshold: number | null;
  description: string | null;
  balance: number;
  avgRate: number | null;
  /** Null, like rates and amounts below, for users without costing.view. */
  stockValue: number | null;
  movementCount: number;
  createdAt: string;
}

/** Lightweight row for pickers (GET /fabrics/options). */
export interface FabricOption {
  id: string;
  code: string;
  name: string;
  unit: FabricUnit;
  balance: number;
  lowStockThreshold: number | null;
  description: string | null;
}

/** Query params for the list endpoint: search, column filters (see components/data-table), page. */
export type FabricFilters = Record<string, string | number | undefined>;

export interface FabricPage {
  fabrics: Fabric[];
  total: number;
  summary: { stockValue: number | null; fabrics: number; inStock: number; reorder: number };
}

/** Fixing a fabric (PUT /fabrics/:id). The code is generated and never edited. */
export interface FabricUpdateInput {
  name: string;
  unit: FabricUnit;
  lowStockThreshold: number | null;
  description: string | null;
}

interface FabricRef {
  id: string;
  code: string;
  name: string;
  unit: FabricUnit;
}

export interface Inward {
  id: string;
  number: number;
  fabric: FabricRef;
  inwardDate: string;
  quantity: number;
  rate: number | null;
  amount: number | null;
  supplier: string | null;
  invoiceRef: string | null;
  notes: string | null;
  /** PENDING: fabric received, bill (rate) still to come. */
  billStatus: "PENDING" | "BILLED";
  billed: { at: string; by: string | null } | null;
  createdBy: string | null;
  /** Who entered it: with "Fix own entries" they may edit or delete it any day. */
  createdById: string;
  createdAt: string;
  /** 0 when first entered; each edit of the date, quantity or rate posts the next revision. */
  revision: number;
  replacesId: string | null;
  /** Set on an older version: the revision that replaced it. */
  replacedById: string | null;
  /** Deleted, or replaced by an edit (then replacedById is set). */
  reversal: { at: string; by: string | null; reason: string | null } | null;
  /** The season that accepted it; null before the first season. */
  seasonId: string | null;
}

/** PATCH /fabrics/inwards/:id. Rate: left out = unchanged (people who cannot see prices). */
export interface InwardEditInput {
  fabricName: string;
  inwardDate: string;
  quantity: number;
  rate?: number | null;
  supplier: string | null;
  invoiceRef: string | null;
  notes: string | null;
}

/** GET /fabrics/:id/overview: the fabric's season in quantities. */
export interface FabricOverview {
  bought: number;
  used: number;
  pendingBills: number;
  lots: { id: string; lotNumber: string; article: string; status: string; used: number }[];
}

/** The bill of fabric received before it (POST /fabrics/inwards/:id/bill). */
export interface BillInput {
  rate: number;
  supplier: string | null;
  invoiceRef: string | null;
  notes: string | null;
}

/** A purchase names its fabric; an unknown name creates it (see POST /fabrics/inwards). */
export interface InwardInput {
  fabricName: string;
  unit: FabricUnit;
  lowStockThreshold: number | null;
  description: string | null;
  inwardDate: string;
  quantity: number;
  /** True when the bill has not come yet: rate is null and is added later. */
  billPending: boolean;
  rate: number | null;
  supplier: string | null;
  invoiceRef: string | null;
  notes: string | null;
}

/** Query params for the list endpoint: search, column filters (see components/data-table), page. */
export type InwardFilters = Record<string, string | number | undefined>;

export interface InwardPage {
  inwards: Inward[];
  total: number;
  totalAmount: number | null;
  /** Posted purchases still waiting for their bill. */
  billsPending: number;
  totalQuantity: Partial<Record<FabricUnit, number>>;
}

export interface Movement {
  id: string;
  fabric: FabricRef;
  date: string;
  type: MovementType;
  qtyIn: number;
  qtyOut: number;
  balance: number;
  reason: string | null;
  inward: { id: string; number: number; invoiceRef: string | null; supplier: string | null } | null;
  createdBy: string | null;
  createdAt: string;
}

/** Query params for the list endpoint: search, column filters (see components/data-table), page. */
export type MovementFilters = Record<string, string | number | undefined>;

export interface MovementPage {
  movements: Movement[];
  total: number;
  /** Received and issued over every matching movement, per unit (kg and m never add up). */
  byUnit: Partial<Record<FabricUnit, { in: number; out: number }>>;
  /** Opening/closing for the chosen period; only when one fabric is selected. */
  summary: { opening: number; totalIn: number; totalOut: number; closing: number } | null;
}

