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
  /** Several symbols counted as one equal-weighted market, separated by commas. Empty: one market. */
  basket: string;
  /** Up to three series to allow for in place of the wider market, separated by commas. */
  factors: string;
  /** How sure the author is that any one event goes their way, from 0.5 to 0.99. Null: not stated. */
  confidence: number | null;
  /** How many versions were checked against history before this one was chosen. */
  versions: number | null;
  /** Parts of an imported file that the form has no field for. They are written back unchanged. */
  kept: Record<string, unknown>;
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
  basket: "",
  factors: "",
  confidence: null,
  versions: null,
  kept: {},
  falsifier: "",
  handle: "",
};

/** "aapl, MSFT" as a list of symbols. */
export const symbols = (text: string): string[] => text.split(",").map((s) => s.trim()).filter(Boolean);
