import { useEffect, useState } from 'react'
import { DatasetSchema } from '../data/schema'
import { scoreMerchants } from '../lib/riskEngine'
import type { ScoredMerchant } from '../types'

// ─── State shape ──────────────────────────────────────────────────────────────

type LoadingState = { status: 'loading' }

type ErrorState = { status: 'error'; message: string }

type ReadyState = {
  status: 'ready'
  merchants: ScoredMerchant[]
  skippedIds: string[]
  asOfDate: string
}

export type MerchantsState = LoadingState | ErrorState | ReadyState

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * Fetches, validates, and scores the bundled merchants.json dataset.
 *
 * - Uses as_of_date from the file (never the browser clock) for reproducibility.
 * - Invalid records are collected in skippedIds and surfaced as a warning;
 *   they do not crash or block the rest of the dashboard.
 * - The scored array is never mutated after initial load.
 */
export function useMerchants(): MerchantsState {
  const [state, setState] = useState<MerchantsState>({ status: 'loading' })

  useEffect(() => {
    // Resolve path relative to the Vite base — works both in dev and on
    // GitHub Pages where the app is served under /dashboard-swym/
    const dataUrl = `${import.meta.env.BASE_URL}data/merchants.json`

    fetch(dataUrl)
      .then(res => {
        if (!res.ok) {
          throw new Error(
            `Failed to load merchants.json — HTTP ${res.status} ${res.statusText}`,
          )
        }
        return res.json()
      })
      .then((raw: unknown) => {
        // Validate the whole file structure with Zod
        const parsed = DatasetSchema.safeParse(raw)

        if (!parsed.success) {
          // Top-level schema failure (missing as_of_date, merchants not an array, etc.)
          const firstIssue = parsed.error.issues[0]
          setState({
            status: 'error',
            message: `merchants.json failed validation: ${firstIssue.path.join('.') || 'root'} — ${firstIssue.message}`,
          })
          return
        }

        // Score all valid merchants; collect any that were skipped
        const { scored, skippedIds } = scoreMerchants(parsed.data)

        setState({
          status: 'ready',
          merchants: scored,
          skippedIds,
          asOfDate: parsed.data.as_of_date,
        })
      })
      .catch((err: unknown) => {
        setState({
          status: 'error',
          message: err instanceof Error ? err.message : String(err),
        })
      })
  }, []) // runs once on mount — scores are fixed to the dataset's as_of_date

  return state
}
