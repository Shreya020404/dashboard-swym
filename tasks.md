# Merchant Churn-Risk Dashboard — Implementation Tasks

Each task is self-contained and verifiable before the next begins.
Verification step after each task: review sample merchant records and their computed risk tier.

---

## Task 1 — Project scaffold & configuration
- Initialise Vite + React + TypeScript project
- Install and configure Tailwind CSS
- Install Zod (schema validation)
- Set `base: '/dashboard-swym/'` in `vite.config.ts`
- Set up `gh-pages` deploy script in `package.json`
- Confirm `npm run dev` and `npm run build` work cleanly

## Task 2 — Data layer: types, schema, and sample dataset
- Define all TypeScript interfaces in `src/types.ts`
- Write Zod validation schema in `src/data/schema.ts`
- Create `public/data/merchants.json` with 8–10 sample records
  covering every risk tier and signal combination
- **Verification:** review sample records and manually confirm
  which tier each one should produce before the engine is built

## Task 3 — Risk engine
- Implement `src/lib/riskEngine.ts` with pure functions:
  - `evaluateSignals` — returns active signals for a merchant
  - `classifyTier` — applies priority-ordered tier rules
  - `resolveAction` — maps tier + dominant signal to action text
  - `scoreMerchants` — top-level function wrapping the above
- **Verification:** run engine against sample dataset; print scored
  output to console and confirm tiers match expected results

## Task 4 — Data hook
- Implement `src/hooks/useMerchants.ts`
  - Fetches `merchants.json`, validates with Zod, runs `scoreMerchants`
  - Returns `{ status: 'loading' | 'error' | 'ready', merchants, skippedIds, asOfDate }`
- Wire into `App.tsx` with loading, error, and empty-state handling

## Task 5 — SummaryBar and FilterBar components
- `SummaryBar.tsx` — displays Total / High / Medium / Low counts
  derived from the filtered merchant array
- `FilterBar.tsx` — tier filter buttons (All / High / Medium / Low)
  and name search input
- Filtering logic (`useMemo`) in `App.tsx`
- **Verification:** confirm counts update correctly when filters change

## Task 6 — MerchantTable and MerchantRow components
- `TierBadge.tsx` — colour-coded chip with text label (not colour alone)
- `SignalTag.tsx` — labelled tag for each active signal
- `MerchantRow.tsx` — name, tier badge, signal tags, recommended action
- `MerchantTable.tsx` — sorted filtered list with semantic `<table>` markup
- Sorting: tier DESC → signal count DESC → name ASC

## Task 7 — GmvSparkline component
- `GmvSparkline.tsx` — plain inline SVG `<polyline>` across 3 points
- Normalise values to SVG viewport; red line if S2 active, grey otherwise
- No charting library

## Task 8 — MerchantModal component
- `MerchantModal.tsx` — focus-trapped dialog (`role="dialog"`, `aria-modal`)
- Shows full merchant detail: all fields, sparkline, days since last transaction
- Close on × button, Escape key, or backdrop click
- Focus returns to triggering row on close

## Task 9 — Accessibility and visual polish
- Keyboard navigation for all interactive elements
- WCAG 2.1 AA colour contrast on tier badges
- Semantic table markup audit
- Responsive layout check (readable on smaller viewports)

## Task 10 — Build and deploy verification
- `npm run build` produces clean `dist/` with correct base path
- `npm run deploy` pushes to `gh-pages` branch
- Verify app loads correctly at `https://Shreya020404.github.io/dashboard-swym/`
