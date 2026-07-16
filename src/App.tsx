import { useMerchants } from './hooks/useMerchants'

export default function App() {
  const state = useMerchants()

  return (
    <div className="min-h-screen bg-gray-50">
      {/* ── Header ─────────────────────────────────────────────────── */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-baseline justify-between">
          <h1 className="text-xl font-semibold text-gray-900">
            Merchant Churn-Risk Dashboard
          </h1>
          {state.status === 'ready' && (
            <span className="text-sm text-gray-400">
              Data as of{' '}
              <time dateTime={state.asOfDate}>
                {new Date(state.asOfDate).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                  timeZone: 'UTC',
                })}
              </time>
            </span>
          )}
        </div>
      </header>

      {/* ── Main content ────────────────────────────────────────────── */}
      <main className="max-w-7xl mx-auto px-6 py-8">

        {/* Loading */}
        {state.status === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 text-gray-500"
          >
            <svg
              className="animate-spin h-5 w-5 text-gray-400"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle
                className="opacity-25"
                cx="12" cy="12" r="10"
                stroke="currentColor" strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v8H4z"
              />
            </svg>
            Loading merchant data…
          </div>
        )}

        {/* Error */}
        {state.status === 'error' && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700"
          >
            <p className="font-medium">Failed to load dashboard data</p>
            <p className="mt-1 text-red-600">{state.message}</p>
          </div>
        )}

        {/* Ready — empty dataset */}
        {state.status === 'ready' && state.merchants.length === 0 && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-gray-200 bg-white px-6 py-12 text-center text-gray-500"
          >
            <p className="font-medium">No merchant records found</p>
            <p className="mt-1 text-sm">
              The dataset loaded successfully but contains no valid entries.
            </p>
          </div>
        )}

        {/* Skipped-record warning (non-blocking) */}
        {state.status === 'ready' && state.skippedIds.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-700"
          >
            <span className="font-medium">
              {state.skippedIds.length} record
              {state.skippedIds.length > 1 ? 's were' : ' was'} skipped due to
              invalid data:
            </span>{' '}
            {state.skippedIds.join(', ')}
          </div>
        )}

        {/* Ready — merchant list placeholder (Tasks 5–8) */}
        {state.status === 'ready' && state.merchants.length > 0 && (
          <div>
            <p className="text-sm text-gray-500 mb-4">
              {state.merchants.length} merchants loaded — scoring complete.
              (Dashboard components coming in Tasks 5–8.)
            </p>
            {/* Temporary debug output — will be replaced by real components */}
            <pre className="rounded-lg bg-white border border-gray-200 p-4 text-xs text-gray-700 overflow-auto max-h-96">
              {state.merchants
                .map(
                  m =>
                    `${m.merchant_id}  ${m.name.padEnd(18)}  ` +
                    `${m.tier.padEnd(6)}  ` +
                    `signals:[${m.activeSignals.map(s => s.id).join('+') || '—'}]  ` +
                    m.recommendedAction,
                )
                .join('\n')}
            </pre>
          </div>
        )}
      </main>
    </div>
  )
}
