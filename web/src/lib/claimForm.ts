/** The fields of the claim form, apart from the YAML checker so other code can use them without it. */
export interface ClaimForm {
  id: string;
  statement: string;
  eventType: string;
  entities: string;
  venue: string;
  symbol: string;
  windowEnd: string;
  expectedSign: "positive" | "negative";
  baseline: "factor_only" | "constant_mean";
  /** abnormal_return for up/down claims; abs_excess_return for "bigger swings either way". */
  measure: "abnormal_return" | "abs_excess_return";
  /** The claim this one answers, if it is a counter-claim or a refinement. */
  respondsTo: { claim: string; stance: "counter" | "refine" } | null;
  /** Second-order claims: how the market relates to the companies in the news (TSM as a supplier). */
  relation: "supplier" | "customer" | "competitor" | "peer" | "cross_asset" | null;
  /** Count only stories these outlets reported first (their domains). Empty: every source. */
  reportedBy: string[];
  minEvents: number;
  falsifier: string;
  handle: string;
}

export const EMPTY_FORM: ClaimForm = {
  id: "clm__v1",
  statement: "",
  eventType: "",
  entities: "",
  venue: "us_equity",
  symbol: "",
  windowEnd: "+1_trading_day",
  expectedSign: "negative",
  baseline: "factor_only",
  measure: "abnormal_return",
  respondsTo: null,
  relation: null,
  reportedBy: [],
  minEvents: 8,
  falsifier: "",
  handle: "",
};
