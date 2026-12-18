// Mirrors the production API (md_backend/src/modules/{cutting,articles,karigars}).
// Weights travel as exact decimal strings in kg; money and counts as numbers or strings as the API sends them.


import type { RecordedSource } from "@/features/wastage/wastage-sources";
export type LotStatus = "DRAFT" | "ACTIVE" | "COMPLETED" | "CANCELLED";

/** REVERSED: deleted (or replaced by an edit) after finalizing. DELETED: deleted before finalizing. */
export type BatchStatus = "DRAFT" | "ISSUED" | "FINALIZED" | "REVERSED" | "DELETED";

export type RollStatus = "DRAFT" | "ISSUED" | "FINALIZED" | "REVERSED";

export type WeightSource = "MEASURED" | "CALCULATED";

/** What a person works as. Mirrors KARIGAR_CATEGORIES in md_backend karigar.schema.ts. */
export const KARIGAR_CATEGORIES = [
  "KARIGAR",
  "CUTTING_MASTER",
  "STITCHING_SUPERVISOR",
  "PACKING_STAFF",
  "GODOWN_STAFF",
  "STORE_KEEPER",
  "MANAGER",
  "ACCOUNTANT",
  "STAFF",
  "OTHER",
] as const;

export type KarigarCategory = (typeof KARIGAR_CATEGORIES)[number];

export type PayMode = "PER_PIECE" | "PER_PALA" | "PER_KG" | "FIXED_JOB" | "SALARY" | "SEASONAL";

export type ListFilters = Record<string, string | number | undefined>;

export interface MarkerSettings {
  widthM: string | null;
  lengthM: string | null;
  /** The unit Panaha / layer length were typed in; the values above are always metres. */
  widthUnit?: "M" | "IN";
  lengthUnit?: "M" | "IN";
  gsm: string | null;
  measuredPalaKg: string | null;
  /** The Pala in the other unit (m for kg fabric, kg for metre fabric); recorded only. */
  palaAltValue?: string | null;
  weightSource: WeightSource;
  repetitionsPerLayer: number;
}

export interface SizeRatio {
  label: string;
  piecesPerPala: number;
  pieceWeightG: string | null;
}

export interface MarkerDefaults extends MarkerSettings {
  sizes: SizeRatio[];
}

export interface Article {
  id: string;
  code: string;
  name: string;
  active: boolean;
  defaultFabric: {
    id: string;
    code: string;
    name: string;
    unit: string;
  } | null;
  defaultMarker: MarkerDefaults | null;
  lots: number;
  createdAt: string;
}

export interface ArticleInput {
  name: string;
  code: string | null;
  defaultFabricId: string | null;
  defaultMarker: MarkerDefaults | null;
  active: boolean;
}

export interface Karigar {
  id: string;
  number: number;
  name: string;
  phone: string | null;
  category: KarigarCategory;
  payMode: PayMode;
  payRate: number | null;
  earned: number | null;
  active: boolean;
  /** On the roster of the season being shown; null when there is no season yet. */
  seasonStatus: SeasonStatus | null;
  notes: string | null;
  /** The login this person uses to see their own ledger. */
  /** The login linked to this person (email or phone, at least one). */
  user: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
  } | null;
  createdAt: string;
}

export type SeasonStatus = "ACTIVE" | "ARCHIVED" | "NOT_ENROLLED";

/** The work a person is being picked for; the server offers only people whose job fits. */
export type WorkPurpose = "CUTTING" | "STITCHING" | "PACKING";

/** Someone already on file who may be the person being added. */
export interface DuplicateCandidate {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  category: KarigarCategory;
  seasonStatus: SeasonStatus | null;
  active: boolean;
  /** Exact name or phone is a strong match; SIMILAR is only a hint. */
  match: "EXACT_NAME" | "EXACT_PHONE" | "SIMILAR";
}

export interface KarigarInput {
  /** Sent after the user saw the matches and said this is someone else. */
  confirmDistinct?: boolean;
  name: string;
  phone: string | null;
  category: KarigarCategory;
  payMode: PayMode;
  /** Left out without See prices & costs: the person keeps their rate (a new one gets 0). */
  payRate?: number;
  active: boolean;
  notes: string | null;
  /** Left out: the login link stays as it is. Changing it needs users.manage. */
  userId?: string | null;
  /** A new login made with this person (needs users.manage). */
  login?: {
    email: string | null;
    phone: string | null;
    roleKey: string;
    mode: "INVITE" | "PASSWORD";
    password?: string;
  };
}

export interface KarigarOption {
  id: string;
  number: number;
  name: string;
  category: KarigarCategory;
  payMode: PayMode;
}

export interface LotListItem {
  id: string;
  lotNumber: string;
  productionDate: string;
  status: LotStatus;
  article: { code: string; name: string };
  fabric: { id: string; code: string; name: string };
  targetQuantity: number | null;
  cutPieces: number;
  batches: number;
  openBatches: number;
}

export interface ProductionSummary {
  lots: Partial<Record<LotStatus, number>>;
  piecesThisMonth: number;
  wastageKgThisMonth: string;
  consumedKgThisMonth: string;
  inCuttingKg: string;
  wastageMThisMonth: string;
  consumedMThisMonth: string;
  inCuttingM: string;
  openBatches: number;
}

export interface LotPage {
  lots: LotListItem[];
  total: number;
  summary: ProductionSummary;
}

export interface BatchListItem {
  id: string;
  number: number;
  cuttingDate: string;
  status: BatchStatus;
  lot: {
    id: string;
    lotNumber: string;
    articleName: string;
    fabricName: string;
    unit: string;
  };
  cuttingMaster: string | null;
  pala: number | null;
  acceptedPieces: number | null;
  issuedKg: string;
  wastageKg: string | null;
}

export interface BatchPage {
  batches: BatchListItem[];
  total: number;
}

export type CuttingState = "STORE" | "CUTTING" | "CONSUMED" | "WASTAGE";

export interface CuttingMovement {
  id: string;
  date: string;
  type: "ISSUE" | "RETURN" | "CONSUME" | "WASTAGE";
  fromState: CuttingState;
  toState: CuttingState;
  quantityKg: string;
  colour: string;
  thaan: string;
  batchId: string;
  batchNumber: number;
  wastageType: string | null;
  reversal: boolean;
  reason: string | null;
  by: string | null;
  at: string;
}

export interface LotCostEntry {
  id: string;
  kind:
    | "FABRIC_CONSUMED"
    | "FABRIC_WASTAGE"
    | "CUTTING_LABOUR"
    | "STITCHING_LABOUR"
    | "PACKING_LABOUR"
    | "ACCESSORIES"
    | "PROCESSING"
    | "OTHER_DIRECT";
  batchNumber: number;
  date: string;
  quantity: string;
  rate: string;
  amount: string;
  reversal: boolean;
}

export interface LotDetail {
  id: string;
  lotNumber: string;
  status: LotStatus;
  productionDate: string;
  targetQuantity: number | null;
  notes: string | null;
  article: { id: string; code: string; name: string };
  /** Null for a lot made from wastage. */
  fabric: {
    id: string;
    code: string;
    name: string;
    unit: string;
    balanceKg: string;
  } | null;
  /** CUTTING, or WASTAGE for a lot made from wastage. */
  source: "CUTTING" | "WASTAGE";
  createdBy: string | null;
  createdAt: string;
  batches: BatchListItem[];
  output: {
    rows: {
      colour: string;
      size: string;
      planned: number;
      accepted: number;
      available: number;
    }[];
    planned: number;
    accepted: number;
    available: number;
  };
  inCuttingKg: string;
  costs: {
    entries: LotCostEntry[];
    total: string;
    perPiece: string | null;
  } | null;
  history: CuttingMovement[];
}

export interface BatchRoll {
  id: string;
  thaan: string;
  issuedKg: string;
  /** Null until entered or posted: finalize works it out. */
  returnedKg: string | null;
  confirmedLayers: number | null;
  note: string | null;
  status: RollStatus;
  estimatedPala: number | null;
  confirmedPala: number | null;
  consumedKg: string | null;
  wastageKg: string | null;
}

export interface Batch {
  id: string;
  number: number;
  status: BatchStatus;
  /** Edited by replacement: same number, new id. An old revision names the one that replaced it. */
  revision: number;
  replacesId: string | null;
  replacedById: string | null;
  cuttingDate: string;
  notes: string | null;
  lot: {
    id: string;
    lotNumber: string;
    status: LotStatus;
    targetQuantity: number | null;
    article: { id: string; code: string; name: string };
    fabric: { id: string; code: string; name: string; unit: string };
  };
  cuttingMaster: { id: string; name: string; payMode: PayMode } | null;
  /** WASTAGE: counted pieces cut from leftover fabric. No Thaan, no Pala, nothing taken from the store. */
  origin: "STOCK" | "WASTAGE";
  wastageSource: RecordedSource | null;
  marker: MarkerSettings & {
    calculatedPalaKg: string | null;
    activePalaKg: string | null;
  };
  sizes: SizeRatio[];
  colours: { id: string; name: string; rolls: BatchRoll[] }[];
  posted: {
    calculationVersion: number;
    issuedKg: string;
    returnedKg: string;
    consumedKg: string;
    wastageKg: string;
    pala: number;
    plannedPieces: number;
    acceptedPieces: number;
    finalizedAt: string;
    finalizedBy: string | null;
  } | null;
  /** provisional: a fabric bill was pending at cutting; the cost is re-posted when it is added. */
  costs: { fabricCost: string | null; earningAmount: string | null; provisional: boolean } | null;
  outputs: {
    colourName: string;
    sizeLabel: string;
    planned: number;
    accepted: number;
    available: number;
  }[];
  reversal: { at: string; by: string | null; reason: string } | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Body of a cutting draft save (PUT /cutting-batches/:id and friends). */
export interface CuttingDraftInput {
  cuttingMasterId: string | null;
  cuttingDate: string;
  notes: string | null;
  marker: MarkerSettings;
  sizes: SizeRatio[];
  colours: {
    id?: string;
    name: string;
    /** A Thaan without a number is numbered by the API; a null return is worked out on finalize. */
    rolls: {
      id?: string;
      thaan?: string;
      issuedKg: string;
      returnedKg: string | null;
      confirmedLayers: number | null;
      note: string | null;
    }[];
  }[];
  saveAsDefault: boolean;
}

export interface CreateLotInput {
  lotNumber: string;
  article: { id: string } | { name: string; code: string | null };
  fabricId: string;
  productionDate: string;
  targetQuantity: number | null;
  notes: string | null;
  cutting?: CuttingDraftInput;
  /** Also issue or finalize the new cutting, in the same request. */
  action?: "issue" | "finalize";
}

export interface UpdateLotInput {
  fabricId?: string;
  productionDate?: string;
  targetQuantity?: number | null;
  notes?: string | null;
  status?: "ACTIVE" | "COMPLETED" | "CANCELLED";
}
