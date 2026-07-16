/**
 * Risk Engine — pure functions, no side effects, no DOM access.
 *
 * Signal × tier → action text is defined in requirements.md §5.2 and
 * design.md §4.3. The ACTION_MATRIX below is the single source of truth
 * for action strings in this codebase.
 */

import type {
  ActiveSignal,
  DatasetFile,
  MerchantRecord,
  RiskTier,
  ScoredMerchant,
  SignalId,
} from '../types'

// ─── Action matrix (signal × tier) ───────────────────────────────────────────
// Strings must match requirements.md §5.2 exactly.

const ACTION_MATRIX: Record<'High' | 'Medium', Record<SignalId, string>> = {
  High: {
    S3: 'Trigger payment method update flow immediately',
    S1: 'Assign to CSM for urgent 1:1 outreach; offer reactivation incentive or credit',
    S2: 'Schedule Quarterly Business Review (QBR) call within 5 business days',
    S4: 'Escalate all open tickets to Tier-2 support; do not proceed with renewal conversation until resolved',
  },
  Medium: {
    S3: 'Send in-app prompt to review and update payment method',
    S1: 'Send automated re-engagement email with product highlights and usage tips',
    S2: 'Share GMV benchmarking report for their category; offer growth consultation call',
    S4: 'Assign a dedicated support contact; follow up on each open ticket within 48 hours',
  },
}

const LOW_ACTION = 'No action required — monitor on next refresh cycle'

// Signal priority order for dominant-signal resolution (S3 > S1 > S2 > S4)
const SIGNAL_PRIORITY: SignalId[] = ['S3', 'S1', 'S2', 'S4']

// ─── Signal evaluation ────────────────────────────────────────────────────────

/**
 * Evaluates all four churn signals for a single merchant.
 * Returns only the signals that are currently active.
 */
export function evaluateSignals(
  m: MerchantRecord,
  daysSinceLastTransaction: number,
): ActiveSignal[] {
  const signals: ActiveSignal[] = []

  // S1 — Transaction Inactivity: strictly greater than 21 days (not >=)
  if (daysSinceLastTransaction > 21) {
    signals.push({ id: 'S1', label: 'No transaction 21+ days' })
  }

  // S2 — GMV Decline: two consecutive months of falling revenue
  const [g0, g1, g2] = m.monthly_gmv_trend
  if (g2 < g1 && g1 < g0) {
    signals.push({ id: 'S2', label: 'GMV declining 2 months' })
  }

  // S3 — Failed Payments: strictly greater than 2 (not >=)
  if (m.failed_payment_count_last_30d > 2) {
    signals.push({ id: 'S3', label: 'Failed payments > 2' })
  }

  // S4 — Unresolved Support Backlog: 2 or more open tickets
  if (m.open_support_tickets >= 2) {
    signals.push({ id: 'S4', label: 'Open tickets ≥ 2' })
  }

  return signals
}

// ─── Tier classification ──────────────────────────────────────────────────────

/**
 * Assigns a risk tier using priority-ordered rules (first match wins):
 *   Rule 1: S3 active → High (regardless of other signals)
 *   Rule 2: 2+ of {S1, S2, S4} active → High
 *   Rule 3: exactly 1 signal active → Medium
 *   Rule 4: no signals → Low
 */
export function classifyTier(signals: ActiveSignal[]): RiskTier {
  const ids = new Set(signals.map(s => s.id))

  // Rule 1 — failed payments alone = High
  if (ids.has('S3')) return 'High'

  // Rule 2 — 2+ of the remaining signals = High
  const nonPaymentActive = (['S1', 'S2', 'S4'] as SignalId[]).filter(id =>
    ids.has(id),
  ).length
  if (nonPaymentActive >= 2) return 'High'

  // Rule 3 — exactly 1 signal = Medium
  if (signals.length === 1) return 'Medium'

  // Rule 4 — no signals = Low
  return 'Low'
}

// ─── Action resolution ────────────────────────────────────────────────────────

/**
 * Returns the recommended next-step action for a merchant.
 * Looks up ACTION_MATRIX[tier][dominantSignal] using SIGNAL_PRIORITY order.
 */
export function resolveAction(tier: RiskTier, signals: ActiveSignal[]): string {
  if (tier === 'Low') return LOW_ACTION
  const dominant = SIGNAL_PRIORITY.find(id => signals.some(s => s.id === id))
  // dominant is always defined when tier is High or Medium (at least 1 signal active)
  return dominant ? ACTION_MATRIX[tier][dominant] : LOW_ACTION
}

// ─── Top-level scorer ─────────────────────────────────────────────────────────

export interface ScoreResult {
  scored: ScoredMerchant[]
  skippedIds: string[]
}

/**
 * Scores all merchants in a validated dataset.
 * Uses as_of_date from the dataset (not the browser clock) as the reference date.
 */
export function scoreMerchants(dataset: DatasetFile): ScoreResult {
  const asOf = new Date(dataset.as_of_date)
  const scored: ScoredMerchant[] = []
  const skippedIds: string[] = []

  for (const m of dataset.merchants) {
    const lastTx = new Date(m.last_transaction_date)

    // Guard: skip records with unparseable dates rather than producing NaN days
    if (isNaN(lastTx.getTime())) {
      skippedIds.push(m.merchant_id)
      continue
    }

    const daysSinceLastTransaction = Math.floor(
      (asOf.getTime() - lastTx.getTime()) / 86_400_000,
    )

    const activeSignals = evaluateSignals(m, daysSinceLastTransaction)
    const tier = classifyTier(activeSignals)
    const recommendedAction = resolveAction(tier, activeSignals)

    scored.push({
      ...m,
      daysSinceLastTransaction,
      activeSignals,
      tier,
      recommendedAction,
    })
  }

  return { scored, skippedIds }
}
