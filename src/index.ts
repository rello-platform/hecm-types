/**
 * @rello-platform/hecm-types
 *
 * Canonical HECM (Home Equity Conversion Mortgage / reverse-mortgage) compute
 * contract for the Rello platform — the single source of truth for the input
 * Milo's deterministic engine consumes and the recommendation it returns.
 *
 * ── Ownership (APP-OWNERSHIP-MATRIX, HECM lock 2026-05-27) ──
 *   - Property Engine (PE) owns the HUD reference data (PLF tables, constants).
 *   - **Milo owns the HECM MATH** — `computeHecmRecommendation` is the canonical
 *     producer of the shapes below. This package codifies *Milo's* contract.
 *   - PFP owns the per-MLO reverse rate-sheet (it threads the v2 inputs).
 *
 * Before this package, three repos hand-mirrored these types
 * (Milo `src/lib/hecm/recommendation.ts`, Rello `src/lib/signals/hecm-eligibility.ts`,
 * PFP `src/lib/hecm/types.ts`). Drift on these shapes is drift on borrower-facing
 * reverse-mortgage dollar math — the highest-stakes silent-NaN surface on the
 * platform. Importing this package makes a HECM contract change a **compile
 * error** in every consumer instead of a silent divergence (CLAUDE.md Rule E).
 *
 * As of v0.2.0 this package also codifies the HECM education-content read shape
 * (`HecmContentPublic` / `HecmContentType`) — a separate Rello-owned surface
 * (Platform Admin authors it; PFP consumes it). See that section below.
 *
 * Pure types only — no runtime emit. Every export is `type`/`interface`, so the
 * package erases at every consumer's compile (no `require()` at runtime → no
 * CJS/ESM boundary hazard; Milo's CommonJS build never resolves it).
 *
 * ── v1 vs v2 ──
 *   v1 = the intent-only envelope (the 12 core fields on `HecmRecommendationCore`).
 *   v2 = additive proceeds/distribution/cost/projection/LESA/HomeSafe blocks.
 *   Milo's compute now ALWAYS returns the full v2 envelope (a v1-only caller
 *   receives the v1 fields verbatim PLUS the additive blocks populated from
 *   defaults), so the v2 blocks on `HecmRecommendation` are REQUIRED. Consumers
 *   that only read the v1 subset (Rello's M2B purchased-lead path) should type
 *   their read/persist shape as `HecmRecommendationCore`.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Shared sub-shapes
// ─────────────────────────────────────────────────────────────────────────────

/** Distribution options a HECM borrower can model (HUD §255 payment plans). */
export type HecmDistributionType =
  | 'LUMP_SUM'
  | 'LOC'
  | 'GROWING_LOC'
  | 'TENURE'
  | 'TERM'
  | 'MODIFIED';

/**
 * One rate-sheet PLU (principal-limit-utilization) band forwarded from the PFP
 * reverse cockpit-rate sheet (`HecmInput.sheetPremiumByPlu`). Structurally
 * identical to PFP's `ReversePremiumBand` (rate-sheet ingestion type) — the
 * engine never re-derives the storage shape, it consumes the resolved bands the
 * proxy threads through.
 */
export interface HecmSheetPremiumBand {
  /** PLU band lower bound (inclusive), in %. */
  pluBandMin: number;
  /** PLU band upper bound (inclusive), in %. */
  pluBandMax: number;
  /** Per-margin price across this band; `price` in points (100 = par). */
  prices: Array<{ margin: number; price: number }>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Engine input
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The typed input `computeHecmRecommendation` consumes. Mapped from
 * `Lead.customFields` by the Rello caller (M2B) / threaded by the PFP HECM
 * workspace proxy (v2). Every v2 field is OPTIONAL + nullable — absent → the
 * engine falls back to a named constant / PE constant / cockpit-policy and never
 * throws. Adding the v2 fields is additive-backward-compatible (Platform Rule L):
 * a v1 caller sending only the v1 fields is byte-identical on every preserved
 * output field.
 *
 * v1 field provenance (the DISCOVERED input contract — `hh_*` Harvest-Home keys):
 *   ownerOccupied    ← cf.hh_owner_occupied      (true | "Y")
 *   intentType       ← cf.hh_intent_type
 *   estimatedValue   ← cf.hh_estimated_value
 *   lien1Balance     ← cf.hh_lien1_est_balance
 *   lien2Balance     ← cf.hh_lien2_est_balance   (optional; only with a 2nd lien)
 *   equityCrosscheck ← cf.hh_equity              (cross-check only; derive is primary)
 */
export interface HecmInput {
  ownerOccupied: boolean | string | null;
  intentType: string | null;
  estimatedValue: number | null;
  lien1Balance: number | null;
  lien2Balance: number | null;
  equityCrosscheck?: number | null;
  /** Explicit youngest-borrower age from the PFP HECM workspace; absent for the
   *  M2B purchased-lead path → engine uses the intent-gated 62 floor. */
  borrowerAge?: number | null;
  /** MLO's real offered HECM expected rate (percent) from the PFP reverse
   *  rate-sheet; absent → the engine's HECM_EXPECTED_RATE fallback (M2B path). */
  expectedRate?: number | null;

  // ── v2 ADDITIVE (all optional/nullable; absent → engine falls back) ──

  /** L4 — borrower's modeled draw percentage of principal limit (0..100). */
  targetPlu?: number | null;
  /** L1 — selected distribution option. */
  distributionType?: HecmDistributionType | null;
  /** L1 — desired monthly draw (TERM/MODIFIED). */
  targetMonthlyPayment?: number | null;
  /** L1 — term years for TERM/MODIFIED (engine clamps [1..30]). */
  termYears?: number | null;
  /** L2 — borrower's monthly income for FA / residual-income check. */
  borrowerIncome?: number | null;
  /** L2 — household family size for residual-income lookup (engine clamps [1..4]). */
  familySize?: number | null;
  /** L2/L3 — projected annual property charges (taxes + insurance + HOA). */
  propertyChargesEstimate?: number | null;
  /** L3 — caller-supplied third-party closing-costs estimate (escrow/title/
   *  appraisal/recording — NOT origination, NOT upfront MIP). */
  thirdPartyClosingCostsEstimate?: number | null;
  /** L9 — projection horizon override (engine clamps [1..30]). */
  projectionHorizonYears?: number | null;
  /** L2/L7 — 2-letter state for residual-income region resolution. */
  state?: string | null;
  /** L4 / §3.3 — sheet-resolved premium-by-PLU bands (drives derivedCoverage). */
  sheetPremiumByPlu?: HecmSheetPremiumBand[] | null;
  /** L4 / §3.3 — borrower's selected margin (sheet-resolved). */
  sheetMargin?: number | null;
  /** §6 cockpit-policy bundle (cascade-resolved illustrative-discovery
   *  assumptions). Absent → named fallbacks. */
  hecmAssumptions?: {
    thirdPartyClosingCostsDefault?: number | null;
    projectionHorizonYears?: number | null;
    servicingFeeAssumption?: number | null;
    propertyChargesFallback?: number | null;
    lesaResidualIncomeShortfallThreshold?: number | null;
  } | null;

  // ── v0.5.0 additive. Left out or null = not asked, and the answer is as before. ──
  /** Age in whole years of a spouse who does NOT borrow (18 to 120). HUD takes the youngest of the borrowers and
   *  an eligible spouse for the loan amount (24 CFR 206.3). A spouse who borrows belongs in `borrowerAge`. */
  spouseAge?: number | null;
  /** Whether that spouse lives in the home. `false` = not an eligible spouse, whose age doesn't count
   *  (24 CFR 206.55(c)(1)(iii)). Left out = lives there. */
  spouseLivesInHome?: boolean | null;
  /** The officer's own figure for how much the home's value changes in a year, in percent (3 = 3%; -10 to 15).
   *  Asks for `HecmRecommendation.family`. */
  homeGrowthPct?: number | null;
  /** They are buying the home with this loan (24 CFR 206.44). `estimatedValue` is then the appraised value; the lesser of
   *  the two is used. `lien1Balance` and `lien2Balance` don't count: the home comes free of them. */
  purchase?: {
    price?: number | null;
    /** Already paid. Left out = none. */
    earnestMoney?: number | null;
    /** What they want to bring to closing, besides the earnest money: at most the price less the earnest money. More than is
     *  needed keeps the rest of the loan for later (Handbook 4000.1, "HECM For Purchase", Monetary Investment). Less than is
     *  needed, or left out = what is needed. */
    cashToClose?: number | null;
  } | null;
  /** The loan replaces a reverse mortgage on the same home (24 CFR 206.53). It is the first mortgage, so its `balance` takes
   *  the place of `lien1Balance`; `lien2Balance` still counts. Not together with `purchase`: HUD gives no credit there. */
  existingReverse?: {
    /** What pays it off today. */
    balance?: number | null;
    /** Its principal limit TODAY, with its growth, from the monthly statement; not the one of closing day. Left out = no `fiveTimes`. */
    principalLimitNow?: number | null;
    /** Its maximum claim amount. */
    maxClaimAmount?: number | null;
    /** The upfront insurance premium really paid on it, after any credit it had itself. */
    upfrontMipPaid?: number | null;
    /** At least one of its borrowers is a borrower on the new loan. `false` = no credit for the premium paid. */
    sameBorrower?: boolean | null;
  } | null;
  /** The appraiser's estimate of the repairs HUD requires, in dollars. */
  repairsEstimate?: number | null;
  /** Some of each: a check every month and a line of credit. It is then the plan shown, and `distributionType` and
   *  `targetMonthlyPayment` don't count. The check is for life, or for `termYears` when that is sent. */
  mix?: { /** the officer's own; left out = half of what is left, as an example */ monthlyPayment?: number | null } | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// v2 additive output blocks
// ─────────────────────────────────────────────────────────────────────────────

/** L1 — distribution-mode block. Every mode is populated for the L6 compare;
 *  `selected` echoes the caller's `distributionType` (null when none chosen). */
export interface HecmDistribution {
  selected: HecmDistributionType | null;
  lumpSum: { amount: number } | null;
  loc: { initialAvailable: number; growthRateMonthly: number } | null;
  growingLoc: {
    initialAvailable: number;
    growthRateMonthly: number;
    trajectory: Array<{ year: number; available: number }>;
  };
  tenure: { monthlyPayment: number; annuityFactor: number } | null;
  term: { monthlyPayment: number; annuityFactor: number; termYears: number } | null;
  modified: { upfrontDraw: number; monthlyPayment: number; remainingLocInitial: number } | null;
}

/** L3 — itemized closing costs (every line $-denominated; all illustrative). */
export interface HecmCosts {
  upfrontMip: number;
  originationFee: number;
  originationFeeSource: 'HUD_LADDER' | 'FIXED_SHEET_LADDER';
  servicingSetAside: number;
  lesa: number;
  thirdPartyClosingCosts: number;
  lienPayoff: number;
  /** upfrontMip + origination + servicing + lesa + thirdParty (NOT lienPayoff). */
  totalFinanced: number;
  /** totalFinanced + lienPayoff (the headline deduction from PL). */
  totalDeducted: number;
}

/** L5 — year-1 / year-2 disbursement breakdown (ML 2014-11 60% year-1 cap). */
export interface HecmFirstYear {
  yearOneCapPct: number;
  mandatoryObligations: number;
  yearOneAvailable: number;
  yearTwoUnlock: number;
}

/** L2 — LESA (Life Expectancy Set-Aside) compute, or a skip with a reason. */
export interface HecmLesa {
  kind: 'NOT_RUN' | 'NOT_REQUIRED' | 'PARTIALLY_FUNDED' | 'FULLY_FUNDED';
  reason:
    | 'income_not_provided'
    | 'family_size_not_provided'
    | 'charges_not_provided'
    | 'fa_passed'
    | null;
  amount: number;
  projectedAnnualPropertyCharges: number | null;
  residualIncomeRequired: number | null;
  residualIncomeShortfall: number | null;
  leFactor: number | null;
}

/** L9 — deterministic over-time projection (NO home-value appreciation). */
export interface HecmProjection {
  horizonYears: number;
  yearMarkers: number[];
  balanceTrajectory: Array<{
    year: number;
    balance: number;
    cumulativeInterest: number;
    cumulativeOngoingMip: number;
  }>;
  growingLocTrajectory: Array<{ year: number; available: number }>;
  tenureStream: {
    monthlyPayment: number;
    cumulativePayments12mo: number;
    cumulativeAtHorizon: number;
  } | null;
  termStream: {
    monthlyPayment: number;
    termYears: number;
    cumulativeAtHorizon: number;
  } | null;
  /** Flat = input.estimatedValue (NEVER a forecast). */
  homeValueReference: number;
  nonRecourseAssertion: true;
}

/** L4 — derived closing-cost coverage (the ONLY premium-touching $-surface). */
export interface HecmDerivedCoverage {
  coverageDollars: number | null;
  /** Engine-side audit only — NEVER rendered (spec §7.2). */
  pricePoints: number | null;
  source: 'sheet' | 'unavailable';
}

/**
 * L7 — HomeSafe routing gate (no compute; a pure routing flag). The engine owns
 * the `above_mca` gate ONLY (it holds the MCA constant). The `under_62`
 * surfacing is NOT an engine concern: GATE 2A nulls an under-62 lead, so there
 * is no engine envelope to carry an under_62 signal — a consumer that wants an
 * under-62 HomeSafe callout must derive it from the borrower age + its own
 * HomeSafe-product matrix when `rec === null`, NOT from this field.
 */
export interface HecmHomesafeRouting {
  shouldSurface: boolean;
  reason: 'above_mca' | null;
}

/**
 * Fixed-rate HECM product eligibility routing (additive — mirrors the
 * `HecmHomesafeRouting` pure-routing-flag pattern; no compute beyond the gate).
 *
 * Fixed-rate HECMs require the full principal limit to be drawn at closing as a
 * single lump sum — the HUD ML 2014-11 year-1 disbursement cap (60% of the
 * principal limit, or the mandatory-obligations floor) means a borrower whose
 * modeled draw (PL utilization) is below 60% cannot satisfy the fixed-rate
 * single-draw requirement and should be routed to an adjustable-rate HECM.
 *
 * The gate keys on `HecmInput.targetPlu` (the borrower's modeled draw % of the
 * principal limit, 0..100):
 *   - `targetPlu` supplied AND ≥ 60 → `available: true`  (`reason: 'pl_utilization_at_or_above_60'`)
 *   - `targetPlu` supplied AND  < 60 → `available: false` (`reason: 'pl_utilization_below_60'`)
 *   - `targetPlu` ABSENT             → `available: null`   (`reason: 'unknown'`)
 *
 * `available: null` means "not determinable" — the engine never guesses a draw
 * figure when none is supplied (Kelly ruling 2026-06-01). A consumer treats
 * `null` and `true` identically (no UI change); only `false` disables the
 * fixed-rate lever. This block is illustrative by inheritance from
 * `illustrative: true` on the envelope — it is NOT a product approval or offer.
 */
export interface HecmFixedRouting {
  available: boolean | null;
  reason:
    | 'pl_utilization_at_or_above_60'
    | 'pl_utilization_below_60'
    | 'unknown';
}

// ─────────────────────────────────────────────────────────────────────────────
// Recommendation envelope
// ─────────────────────────────────────────────────────────────────────────────

/** Whose age the principal limit is worked out on (v0.5.0). The monthly payment and the LESA stay on the borrower's age. */
export interface HecmPrincipalLimitAge {
  age: number;
  basedOn: 'borrower' | 'spouse';
}

/**
 * What is left for the family if the loan is paid off from the home in a given year (v0.5.0), for the chosen plan.
 * Whole dollars. The cost of selling isn't in it. `homeGrowthPct` is the officer's own figure, not HUD's.
 */
export interface HecmFamily {
  homeGrowthPct: number;
  /** Years 1 to 25, in order. `left` = homeValue - balance, never below 0 (no personal liability, 24 CFR 206.27(b)(8)). */
  years: Array<{
    year: number;
    homeValue: number;
    balance: number;
    left: number;
    /** v0.6.0. What is open on the line of credit in that year, if they leave it: the chosen plan's own line, without what
     *  the plan draws at closing or keeps for its payments, grown until then. In a year that `projection.growingLocTrajectory`
     *  has, the same figure. 0 for a plan without a line. Not part of `left`: money nobody drew isn't owed. */
    creditLine: number;
  }>;
}

/**
 * A home bought with the loan (v0.5.0). price = earnest money + towardPrice + cashToClose, to the dollar when they are whole
 * dollars. Handbook 4000.1, "Borrower's Funds to Close"; 24 CFR 206.44(a).
 */
export interface HecmPurchase {
  price: number;
  earnestMoney: number;
  /** What the loan pays toward the price, after its own costs and set-asides. */
  towardPrice: number;
  /** What they bring to closing, besides the earnest money: what is needed, or more when they want to. */
  cashToClose: number;
  /** The least they must bring. Less than `cashToClose` = they bring more, and the rest of the loan is in `estNetAvailable`. */
  leastCashToClose: number;
}

/** A reverse mortgage that replaces one (v0.5.0). Handbook 4000.1, "HECM-to-HECM Refinance"; 24 CFR 206.53. */
export interface HecmReplacement {
  /** The upfront premium after the credit, and the credit itself. */
  premiumDue: number;
  premiumCredit: number;
  /**
   * HUD's "five times" test. It says ONLY whether the amounts let the borrower skip counseling; HUD has other conditions for
   * that. It NEVER says whether the loan is allowed. HUD's own texts give two readings of the number: at most `notMetUpTo`
   * (5 x the cost) both say no, above `metAbove` (6 x) both say yes, between them `not_confirmed`.
   * Null: `principalLimitNow` wasn't sent.
   */
  fiveTimes: {
    result: 'met' | 'not_met' | 'not_confirmed';
    /** The new principal limit less the old loan's of today. Can be below 0. */
    increase: number;
    /** The closing costs and the premium due. */
    cost: number;
    notMetUpTo: number;
    metAbove: number;
  } | null;
}

/** Repairs HUD requires (v0.5.0). Handbook 4000.1, "Repair Set-Asides"; 24 CFR 206.19(f)(1), 206.47. */
export interface HecmRepairs {
  estimate: number;
  /** 150% of the estimate, kept back from the loan; 0 when they must be done before closing. */
  setAside: number;
  when: 'after_closing' | 'before_closing' | 'none';
  /** Why before closing: over 15% of the maximum claim amount, or a purchase (the seller does them). */
  beforeClosingBecause: 'over_15_percent' | 'purchase' | null;
  /** The lender's repair fee is NOT in the figures. HUD allows up to the greater of $50 and 1.5% of the amount advanced. */
  lenderFee: { included: false; maxPct: number; orDollarsIfMore: number };
}

/** A check every month and a line of credit (v0.5.0). 24 CFR 206.25(g). */
export interface HecmMix {
  /** True: the officer gave no payment, so the split is ours, half and half. No HUD rule says how to split; call it an example. */
  example: boolean;
  /** Held to the first-year limit. */
  monthlyPayment: number;
  /** Null = for life. */
  termYears: number | null;
  /** The line in all, and how much of it can be drawn in the first year. */
  creditLine: number;
  creditLineFirstYear: number;
}

/** A box of `HecmInput` that is needed and wasn't given, or can't be used as given (v0.5.0). */
export type HecmMissingInput =
  | 'ownerOccupied'
  | 'intentType'
  | 'estimatedValue'
  | 'spouseAge'
  | 'homeGrowthPct'
  | 'purchase.price'
  | 'purchase.earnestMoney'
  | 'purchase.cashToClose'
  /** sent together with `purchase` */
  | 'existingReverse'
  | 'existingReverse.balance'
  | 'existingReverse.principalLimitNow'
  | 'existingReverse.maxClaimAmount'
  | 'existingReverse.upfrontMipPaid'
  | 'existingReverse.sameBorrower'
  | 'repairsEstimate'
  | 'mix.monthlyPayment';

/**
 * Why there is no answer (v0.5.0). `could_not_be_read` is NOT "doesn't fit": Property Engine was down, slow, or its
 * answer made no sense. Say so, and offer to try again.
 */
export type HecmNoAnswer =
  | { reason: 'not_their_home' }
  | { reason: 'age'; /** the youngest borrower's */ age: number; minimumAge: number }
  /** `minimumIsOurs`: the limit is ours, not HUD's. Never say HUD asks for it. */
  | { reason: 'equity'; equity: number; minimumEquity: number; minimumIsOurs: true }
  /** What must be paid at closing or set aside is more than the loan allows. 0 = it fits exactly, and nothing is left. */
  | { reason: 'short'; cashToBring: number }
  | { reason: 'not_given'; missing: HecmMissingInput[] }
  | { reason: 'could_not_be_read'; what: 'limits' | 'factor' | 'set_aside' };

/**
 * The v1 core of a HECM recommendation — the intent-only envelope. This is the
 * exact subset the Rello M2B purchased-lead path reads and persists (as an
 * opaque `Lead.customFields.hecm_eligibility` jsonb blob). Consumers that never
 * read the v2 blocks should type their read shape as `HecmRecommendationCore`.
 */
export interface HecmRecommendationCore {
  signalBasis: 'reverse_mortgage_intent';
  ownerOccupiedConfirmed: true;
  /** PLF age basis: the 62 floor (no explicit age / intent-gated path) or the
   *  explicit youngest-borrower age supplied by the PFP HECM workspace. */
  ageBasis: 'intent_gated_62_floor' | 'explicit_borrower_age';
  /** Derived: value − liens. */
  equity: number;
  maxClaimAmount: number;
  principalLimit: number;
  /** Existing mortgage/HELOC balance the HECM retires (lien1 + lien2); 0 if none.
   *  Already netted out of `estNetAvailable`. */
  liensPaidOff: number;
  /** Headline net available — L3-itemized: principalLimit − (upfrontMip +
   *  origination + servicing + lesa + thirdPartyClosing + lienPayoff). Always
   *  > 0 when a rec is returned (GATE 4 nulls the rec when ≤ 0). */
  estNetAvailable: number;
  /** The rate actually used for the PLF lookup (HUD-grid-snapped); the MLO's
   *  offered rate when supplied, else the engine's HECM_EXPECTED_RATE fallback. */
  expectedRate: number;
  /** 'sheet' = the MLO's real offered rate from the PFP reverse rate-sheet;
   *  'default' = the HECM_EXPECTED_RATE fallback. */
  expectedRateBasis: 'sheet' | 'default';
  sourceMortgageeLetter: string;
  /** NEVER a quote/offer (SPEC §4.4 / L8) — covers the v2 blocks by inheritance. */
  illustrative: true;
}

/**
 * The full HECM recommendation Milo's `computeHecmRecommendation` returns: the
 * v1 core PLUS the v2 additive blocks (always present — see header). Every v2
 * block is illustrative by inheritance from `illustrative: true`.
 */
export interface HecmRecommendation extends HecmRecommendationCore {
  distribution: HecmDistribution;
  costs: HecmCosts;
  firstYear: HecmFirstYear;
  lesa: HecmLesa;
  projection: HecmProjection;
  /** null when the proxy didn't pass premiumByPlu + margin + targetPlu (sheet
   *  absent or expectedRate-only path). */
  derivedCoverage: HecmDerivedCoverage | null;
  homesafeRouting: HecmHomesafeRouting;
  /** Fixed-rate HECM eligibility routing (v0.3.0 additive — Kelly ruling
   *  2026-06-01). OPTIONAL so consumers compiled against ≤v0.2.0 (which never
   *  read it) stay byte-identical; Milo's `computeHecmRecommendation` always
   *  populates it. Absent/`undefined` ⇒ treat as `available: null` (no change to
   *  current behavior). See `HecmFixedRouting`. */
  hecmFixedRouting?: HecmFixedRouting;
  /** Whose age the loan amount is worked out on (v0.5.0). Only when `spouseAge` was sent. */
  principalLimitAge?: HecmPrincipalLimitAge;
  /** What is left for the family, years 1 to 25 (v0.5.0). Only when `homeGrowthPct` was sent. */
  family?: HecmFamily;
  /** Only when `purchase` was sent (v0.5.0). `liensPaidOff` is then 0, and `costs.totalDeducted` has `towardPrice` in it. */
  purchase?: HecmPurchase;
  /** Only when `existingReverse` was sent (v0.5.0). `costs.upfrontMip` is then `premiumDue`. */
  replacement?: HecmReplacement;
  /** Only when `repairsEstimate` was sent (v0.5.0). `costs.totalFinanced` then has `setAside` in it. */
  repairs?: HecmRepairs;
  /** Only when `mix` was sent (v0.5.0). `distribution.selected` is then MODIFIED, and the balances are of this plan. */
  mix?: HecmMix;
}

/**
 * Milo `/api/hecm/recommend` HTTP envelope. `data === null` on a 200 is a
 * SUCCESS — "computed, not a candidate" (gates failed) — NOT an error; consumers
 * distinguish by `data === null`. On a 4xx/5xx, `success` is false and `error`
 * carries the reason.
 */
export interface HecmRecommendResponse {
  success: boolean;
  data: HecmRecommendation | null;
  error?: string;
  /** Beside `data`, on a 200 whose `data` is null: why (v0.5.0). Absent = an answer, or a Milo older than v0.5.0. */
  noAnswer?: HecmNoAnswer;
}

// ─────────────────────────────────────────────────────────────────────────────
// HECM education content (v0.2.0 — additive)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Published HECM education-content row, served by Rello's read API
 * (`GET /api/hecm/content`, ApiKey-authed). This is a SEPARATE surface from the
 * compute contract above:
 *
 *   - **Rello (Platform Admin) owns** authoring + publishing this content
 *     (APP-OWNERSHIP-MATRIX — HECM education content). The Prisma `HecmContent`
 *     model + `HecmContentType` enum live in Rello; the read route serializes
 *     this shape. Rello's definition is canonical and this package codifies it.
 *   - **PFP consumes** it — the HECM-advisor workspace pulls the ACTIVE set
 *     dynamically (content is data, not code: edited in admin, reflected in PFP
 *     with no redeploy) and renders it.
 *
 * Only ACTIVE rows are ever served. Importing this type makes a content-shape
 * change a compile error in PFP instead of a silent re-declared-mirror drift
 * (CLAUDE.md Rule E) — the same drift class the compute types above retired.
 *
 * `contentType` is the serialized string value (kept as `string`, not the
 * `HecmContentType` union, so a new admin-authored category never breaks the
 * read path); use `HecmContentType` when narrowing the known categories.
 */
export interface HecmContentPublic {
  id: string;
  slug: string;
  contentType: string;
  category: string | null;
  fieldKey: string | null;
  title: string;
  body: string;
  sortOrder: number;
}

/**
 * The known `contentType` categories authored in Platform Admin — the TypeScript
 * mirror of Rello's `HecmContentType` Prisma enum:
 *   - FIELD_COACH_NOTE — per-intake-field coaching note (`fieldKey` set)
 *   - HECM_101_CARD    — how-it-works / key-terms education card
 *   - OBJECTION        — objection + handling answer (answer in `body`)
 *   - COMPLIANCE_NOTE  — say / don't-say compliance guidance
 */
export type HecmContentType =
  | 'FIELD_COACH_NOTE'
  | 'HECM_101_CARD'
  | 'OBJECTION'
  | 'COMPLIANCE_NOTE';
