/**
 * Standalone verification script — runs the risk engine against
 * merchants.json and prints scored output for all 14 merchants.
 * No build step required; runs directly with Node.
 */

import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const raw = JSON.parse(
  readFileSync(join(__dirname, '../public/data/merchants.json'), 'utf8'),
)

const asOf = new Date(raw.as_of_date)

// ── Inline engine (mirrors src/lib/riskEngine.ts exactly) ────────────────────

const ACTION_MATRIX = {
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
const SIGNAL_PRIORITY = ['S3', 'S1', 'S2', 'S4']

function evaluateSignals(m, days) {
  const s = []
  if (days > 21)                              s.push({ id: 'S1', label: 'No transaction 21+ days' })
  const [g0, g1, g2] = m.monthly_gmv_trend
  if (g2 < g1 && g1 < g0)                    s.push({ id: 'S2', label: 'GMV declining 2 months' })
  if (m.failed_payment_count_last_30d > 2)    s.push({ id: 'S3', label: 'Failed payments > 2' })
  if (m.open_support_tickets >= 2)            s.push({ id: 'S4', label: 'Open tickets ≥ 2' })
  return s
}

function classifyTier(signals) {
  const ids = new Set(signals.map(s => s.id))
  if (ids.has('S3')) return 'High'
  const nonPay = ['S1', 'S2', 'S4'].filter(id => ids.has(id)).length
  if (nonPay >= 2) return 'High'
  if (signals.length === 1) return 'Medium'
  return 'Low'
}

function resolveAction(tier, signals) {
  if (tier === 'Low') return LOW_ACTION
  const dom = SIGNAL_PRIORITY.find(id => signals.some(s => s.id === id))
  return dom ? ACTION_MATRIX[tier][dom] : LOW_ACTION
}

// ── Score and print ───────────────────────────────────────────────────────────

const TIER_COLOR = { High: '\x1b[31m', Medium: '\x1b[33m', Low: '\x1b[32m' }
const RESET = '\x1b[0m'

console.log(`\nas_of_date: ${raw.as_of_date}\n`)
console.log('─'.repeat(110))

for (const m of raw.merchants) {
  const days = Math.floor((asOf - new Date(m.last_transaction_date)) / 86_400_000)
  const signals = evaluateSignals(m, days)
  const tier = classifyTier(signals)
  const action = resolveAction(tier, signals)
  const color = TIER_COLOR[tier]
  const sigLabels = signals.length ? signals.map(s => s.id).join('+') : '—'

  console.log(
    `${m.merchant_id}  ${m.name.padEnd(18)}` +
    `  days:${String(days).padStart(3)}` +
    `  signals:[${sigLabels.padEnd(8)}]` +
    `  ${color}${tier.padEnd(6)}${RESET}` +
    `  ${action}`,
  )
}

console.log('─'.repeat(110))
console.log()
