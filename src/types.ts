// ─── Raw data shapes (as they appear in merchants.json) ──────────────────────

export interface MerchantRecord {
  merchant_id: string
  name: string
  signup_date: string
  last_transaction_date: string
  /** Absolute GMV in USD. Index 0 = oldest month, index 2 = most recent. */
  monthly_gmv_trend: [number, number, number]
  open_support_tickets: number
  resolved_support_tickets_last_30d: number
  failed_payment_count_last_30d: number
  /** Display-only — not used in risk scoring. */
  login_frequency_last_30d: number
}

export interface DatasetFile {
  /** ISO 8601 date. Fixed reference date for all signal computations. */
  as_of_date: string
  merchants: MerchantRecord[]
}

// ─── Risk engine output types ─────────────────────────────────────────────────

export type RiskTier = 'High' | 'Medium' | 'Low'

export type SignalId = 'S1' | 'S2' | 'S3' | 'S4'

export interface ActiveSignal {
  id: SignalId
  label: string
}

/** A merchant record enriched with computed risk fields. */
export interface ScoredMerchant extends MerchantRecord {
  daysSinceLastTransaction: number
  activeSignals: ActiveSignal[]
  tier: RiskTier
  recommendedAction: string
}
