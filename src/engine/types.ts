export type BankId = 'NWB' | 'KCB' | 'TRB' | 'MPB' | 'BSF';

export interface Bank {
  id: BankId;
  name: string;
}

export type AccountKind =
  | 'retail'
  | 'merchant'
  | 'employer'
  | 'aggregator'
  | 'mule'
  | 'collector';

export type Typology =
  | 'fan_in'
  | 'layering'
  | 'structuring'
  | 'cycle'
  | 'dormant'
  | 'low_slow';

export interface Account {
  id: number;
  /** Pseudonymous token: what the consortium sees instead of an account number. */
  token: string;
  bank: BankId;
  kind: AccountKind;
  kyc: 'individual' | 'business';
  /** Day the account was opened, relative to the window start (negative = before). */
  openedDay: number;
  /** A short synthetic description, e.g. "Pharmacy" or "Salaried customer". */
  desc: string;
  /** Ground truth: 1 = planted mule-network account. Never used by the detector. */
  label: 0 | 1;
  typology?: Typology;
  ringId?: number;
  /** Ground truth note for legitimate accounts that look suspicious on purpose. */
  lookAlike?: string;
}

/** Counterparty id for money leaving or entering the consortium (cash, other institutions). */
export const OUTSIDE = -1;

export type Channel = 'UPI' | 'IMPS' | 'NEFT' | 'CASH' | 'EXT';

export interface Txn {
  id: number;
  from: number; // account id or OUTSIDE
  to: number; // account id or OUTSIDE
  amount: number; // whole rupees
  t: number; // minutes since window start
  channel: Channel;
}

export interface PlantedRing {
  id: number;
  typology: Typology;
  members: number[];
  victims: number[];
  startDay: number;
}

export interface Dataset {
  seed: number;
  banks: Bank[];
  accounts: Account[];
  txns: Txn[];
  rings: PlantedRing[];
  windowDays: number;
  windowStart: string; // ISO date of day 0
}

export type ReasonCode =
  | 'R01'
  | 'R02'
  | 'R03'
  | 'R04'
  | 'R05'
  | 'R06'
  | 'R07'
  | 'R08'
  | 'R09'
  | 'R10'
  | 'M01'
  | 'M02'
  | 'M03'
  | 'M04';

export interface Reason {
  code: ReasonCode;
  points: number; // negative for mitigating factors
  evidence: string;
}

export interface Features {
  inAmt: number;
  outAmt: number;
  nIn: number;
  nOut: number;
  uniqueSenders: number;
  uniqueReceivers: number;
  /** Share of inflow forwarded within 2 hours (FIFO-matched). */
  fast2h: number;
  /** Share of inflow forwarded within 24 hours. */
  fast24h: number;
  /** Amount-weighted median minutes between receiving and forwarding. */
  medianDwellMin: number;
  /** Most one-off senders seen inside any 24-hour window. */
  oneOffBurst: number;
  /** Longest chain of rapid relay hops (transactions) passing through this account. */
  chainLen: number;
  inCycle: boolean;
  /** Outflows of ₹45,000–49,999 funded from money received in the previous 24 hours. */
  structuredSplits: number;
  firstActiveDay: number;
  ageDays: number;
  crossBankOutShare: number;
  /** Share of inflow withdrawn as cash or sent outside within 6 hours of arrival. */
  rapidCashOut: number;
  /** Share of outflow going to counterparties paid on 3 or more distinct days. */
  repeatOutShare: number;
  /** Coefficient of variation of gaps between outflow days (low = regular schedule). */
  outCadenceCv: number;
  outDays: number;
  salaryFromBusiness: boolean;
}

export interface Scored {
  id: number;
  score: number;
  base: number;
  reasons: Reason[];
  features: Features;
}

export interface Ring {
  id: number;
  members: number[];
  banks: BankId[];
  volume: number;
  typology: string;
  maxScore: number;
  firstT: number;
  lastT: number;
  /** Accounts that sent money into the ring and look like victims. */
  victims: number[];
}

export interface Confusion {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number;
  recall: number;
  f1: number;
  fpr: number;
}
