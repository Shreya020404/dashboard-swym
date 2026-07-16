# Merchant Churn-Risk Dashboard — Technical Design

_Derived from `requirements.md` (all questions resolved)._

---

## 1. Technology Choices

| Concern | Decision | Rationale |
|---|---|---|
| Framework | React (Vite) | Component model fits the card/modal/filter pattern; Vite produces a static build directory deployable directly to GitHub Pages |
| Styling | Tailwind CSS | Utility-first; no runtime CSS-in-JS overhead; colour tokens map cleanly to risk tier badges |
| State management | React `useState` / `useReducer` (no external library) | Dataset is small and read-only after load; no async mutations; global state library would be over-engineering |
| Charts (GMV sparkline) | Plain inline SVG (`<polyline>`) | Only 3 data points — a charting library adds unnecessary bundle weight; a hand-rolled SVG is ~30 lines and fully sufficient |
| Build / deploy | Vite + `vite-plugin-gh-pages` or manual `gh-pages` CLI | Single command deploy; no CI required for v1 |
| Testing | Vitest + React Testing Library | Co-located with Vite; no additional config needed |

---

## 2. Project Structure

```
/
├── public/
│   └── data/
│       └── merchants.json          # Bundled dataset (as_of_date + merchants array)
├── src/
│   ├── data/
│   │   └── schema.ts               # Zod schema for merchant record validation
│   ├── lib/
│   │   └── riskEngine.ts           # Pure signal + tier + action computation
│   ├── components/
│   │   ├── SummaryBar.tsx          # Filtered aggregate counts (High/Medium/Low/Total)
│   │   ├── FilterBar.tsx           # Tier filter buttons + name search input
│   │   ├── MerchantTable.tsx       # Sorted, filtered merchant list
│   │   ├── MerchantRow.tsx         # Single row: name, tier badge, signals, action
│   │   ├── MerchantModal.tsx       # Full detail modal
│   │   ├── TierBadge.tsx           # Colour-coded + labelled risk tier chip
│   │   ├── SignalTag.tsx           # Individual active signal label
│   │   └── GmvSparkline.tsx        # 3-point GMV trend visual
│   ├── hooks/
│   │   └── useMerchants.ts         # Load JSON, validate, compute risk, expose state
│   ├── types.ts                    # Shared TypeScript interfaces
│   ├── App.tsx
│   └── main.tsx
├── vite.config.ts
└── package.json
```

---

## 3. Data Layer

### 3.1 Dataset file (`public/data/merchants.json`)

```json
{
  "as_of_date": "2024-07-01",
  "merchants": [
    {
      "merchant_id": "m_001",
      "name": "Acme Retail",
      "signup_date": "2022-03-15",
      "last_transaction_date": "2024-06-05",
      "monthly_gmv_trend": [42000, 38000, 31000],
      "open_support_tickets": 3,
      "resolved_support_tickets_last_30d": 1,
      "failed_payment_count_last_30d": 4,
      "login_frequency_last_30d": 2
    }
  ]
}
```

### 3.2 TypeScript interfaces (`src/types.ts`)

```ts
export interface MerchantRecord {
  merchant_id: string;
  name: string;
  signup_date: string;
  last_transaction_date: string;
  monthly_gmv_trend: [number, number, number];
  open_support_tickets: number;
  resolved_support_tickets_last_30d: number;
  failed_payment_count_last_30d: number;
  login_frequency_last_30d: number;
}

export interface DatasetFile {
  as_of_date: string;
  merchants: MerchantRecord[];
}

export type RiskTier = 'High' | 'Medium' | 'Low';
export type SignalId = 'S1' | 'S2' | 'S3' | 'S4';

export interface ActiveSignal {
  id: SignalId;
  label: string;
}

export interface ScoredMerchant extends MerchantRecord {
  daysSinceLastTransaction: number;
  activeSignals: ActiveSignal[];
  tier: RiskTier;
  recommendedAction: string;
}
```

### 3.3 Validation (`src/data/schema.ts`)

Use [Zod](https://zod.dev/) to validate each record at runtime. Invalid records are collected into a `skipped` array and surfaced as a non-blocking warning banner; valid records proceed to scoring.

```ts
import { z } from 'zod';

export const MerchantSchema = z.object({
  merchant_id: z.string(),
  name: z.string(),
  signup_date: z.string().date(),
  last_transaction_date: z.string().date(),
  monthly_gmv_trend: z.tuple([z.number(), z.number(), z.number()]),
  open_support_tickets: z.number().int().nonnegative(),
  resolved_support_tickets_last_30d: z.number().int().nonnegative(),
  failed_payment_count_last_30d: z.number().int().nonnegative(),
  login_frequency_last_30d: z.number().int().nonnegative(),
});

export const DatasetSchema = z.object({
  as_of_date: z.string().date(),
  merchants: z.array(MerchantSchema),
});
```

---

## 4. Risk Engine (`src/lib/riskEngine.ts`)

Pure functions only — no side effects, no DOM access. Fully unit-testable in isolation.

### 4.1 Signal evaluation

```ts
function evaluateSignals(m: MerchantRecord, daysSince: number): ActiveSignal[] {
  const signals: ActiveSignal[] = [];

  // S1 — Transaction Inactivity
  if (daysSince > 21)
    signals.push({ id: 'S1', label: 'No transaction 21+ days' });

  // S2 — GMV Decline (2 consecutive months)
  const [g0, g1, g2] = m.monthly_gmv_trend;
  if (g2 < g1 && g1 < g0)
    signals.push({ id: 'S2', label: 'GMV declining 2 months' });

  // S3 — Failed Payments
  if (m.failed_payment_count_last_30d > 2)
    signals.push({ id: 'S3', label: 'Failed payments > 2' });

  // S4 — Unresolved Support Backlog
  if (m.open_support_tickets >= 2)
    signals.push({ id: 'S4', label: 'Open tickets ≥ 2' });

  return signals;
}
```

### 4.2 Tier classification

Rules evaluated in priority order; first match wins.

```ts
function classifyTier(signals: ActiveSignal[]): RiskTier {
  const ids = new Set(signals.map(s => s.id));

  // Rule 1: S3 alone triggers High
  if (ids.has('S3')) return 'High';

  // Rule 2: 2+ of {S1, S2, S4} also triggers High
  const nonPaymentCount = ['S1', 'S2', 'S4'].filter(id => ids.has(id as SignalId)).length;
  if (nonPaymentCount >= 2) return 'High';

  // Rule 3: exactly 1 signal → Medium
  if (signals.length === 1) return 'Medium';

  // Rule 4: no signals → Low
  return 'Low';
}
```

### 4.3 Action mapping

Action text is derived from a signal × tier matrix (see `requirements.md §5.2`). Both dimensions matter — the same signal produces different text at High vs. Medium. The full matrix, used verbatim in the engine:

| Signal | High | Medium |
|---|---|---|
| S3 | Trigger payment method update flow immediately | Send in-app prompt to review and update payment method |
| S1 | Assign to CSM for urgent 1:1 outreach; offer reactivation incentive or credit | Send automated re-engagement email with product highlights and usage tips |
| S2 | Schedule Quarterly Business Review (QBR) call within 5 business days | Share GMV benchmarking report for their category; offer growth consultation call |
| S4 | Escalate all open tickets to Tier-2 support; do not proceed with renewal conversation until resolved | Assign a dedicated support contact; follow up on each open ticket within 48 hours |
| Low (any) | — | No action required — monitor on next refresh cycle |

```ts
const SIGNAL_PRIORITY: SignalId[] = ['S3', 'S1', 'S2', 'S4']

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

function resolveAction(tier: RiskTier, signals: ActiveSignal[]): string {
  if (tier === 'Low') return LOW_ACTION
  const dominant = SIGNAL_PRIORITY.find(id => signals.some(s => s.id === id))
  return dominant ? ACTION_MATRIX[tier][dominant] : LOW_ACTION
}
```

### 4.4 Top-level scorer

```ts
export function scoreMerchants(dataset: DatasetFile): {
  scored: ScoredMerchant[];
  skippedIds: string[];
} {
  const asOf = new Date(dataset.as_of_date);

  return dataset.merchants.map(m => {
    const lastTx = new Date(m.last_transaction_date);
    const daysSince = Math.floor((asOf.getTime() - lastTx.getTime()) / 86_400_000);
    const activeSignals = evaluateSignals(m, daysSince);
    const tier = classifyTier(activeSignals);
    const recommendedAction = resolveAction(tier, activeSignals);

    return { ...m, daysSinceLastTransaction: daysSince, activeSignals, tier, recommendedAction };
  });
}
```

---

## 5. Data Hook (`src/hooks/useMerchants.ts`)

Handles fetch, validation, scoring, and exposes derived state to the UI.

```ts
type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; merchants: ScoredMerchant[]; skippedIds: string[]; asOfDate: string };

export function useMerchants(): State {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    fetch('/data/merchants.json')
      .then(r => r.json())
      .then(raw => {
        const parsed = DatasetSchema.safeParse(raw);
        if (!parsed.success) {
          setState({ status: 'error', message: 'merchants.json failed schema validation.' });
          return;
        }
        const { scored, skippedIds } = scoreMerchants(parsed.data);
        setState({ status: 'ready', merchants: scored, skippedIds, asOfDate: parsed.data.as_of_date });
      })
      .catch(e => setState({ status: 'error', message: String(e) }));
  }, []);

  return state;
}
```

---

## 6. UI Component Design

### 6.1 App layout

```
┌─────────────────────────────────────────────────────┐
│  Header: "Merchant Churn-Risk Dashboard"  as_of_date│
├─────────────────────────────────────────────────────┤
│  SummaryBar: [Total: N] [High: N] [Medium: N] [Low: N] (filtered counts)
├─────────────────────────────────────────────────────┤
│  FilterBar: [All] [High] [Medium] [Low]   🔍 Search  │
├─────────────────────────────────────────────────────┤
│  MerchantTable                                       │
│  ┌──────────────┬───────┬──────────────┬──────────┐ │
│  │ Merchant     │ Tier  │ Signals      │ Action   │ │
│  ├──────────────┼───────┼──────────────┼──────────┤ │
│  │ Acme Retail  │ HIGH  │ S3 S1        │ Trigger… │ │
│  │ …            │ …     │ …            │ …        │ │
│  └──────────────┴───────┴──────────────┴──────────┘ │
└─────────────────────────────────────────────────────┘
         [MerchantModal opens on row click]
```

### 6.2 Sorting logic (implemented in `MerchantTable`)

```
TIER_ORDER = { High: 0, Medium: 1, Low: 2 }
sort by: TIER_ORDER[tier] ASC
  then: activeSignals.length DESC
  then: name ASC (locale-aware)
```

### 6.3 SummaryBar

Receives the **filtered** merchant array (post-search, post-tier-filter). Computes counts locally from props. Re-renders automatically when filters change via React's data flow.

### 6.4 FilterBar

Manages two pieces of state lifted to `App`:
- `tierFilter: RiskTier | 'All'` — default `'All'`
- `searchQuery: string` — default `''`

Filtering is applied inside `App` (or a `useMemo`) before passing the result to `SummaryBar` and `MerchantTable`.

```ts
const filtered = useMemo(() =>
  merchants
    .filter(m => tierFilter === 'All' || m.tier === tierFilter)
    .filter(m => m.name.toLowerCase().includes(searchQuery.toLowerCase())),
  [merchants, tierFilter, searchQuery]
);
```

### 6.5 TierBadge

Colour alone is insufficient for WCAG 2.1 AA — badge must carry both colour and text label.

| Tier | Background | Text | Label |
|---|---|---|---|
| High | `red-100` | `red-800` | "HIGH" |
| Medium | `amber-100` | `amber-800` | "MEDIUM" |
| Low | `green-100` | `green-800` | "LOW" |

### 6.6 MerchantModal

Triggered by clicking any merchant row. Implemented as a focus-trapped dialog (`role="dialog"`, `aria-modal="true"`).

Contents:
- Merchant name + tier badge (header)
- Recommended action (highlighted callout)
- Active signals list
- Detail fields: signup date, last transaction date, days since last transaction
- GMV trend: `GmvSparkline` + raw values (e.g. "$42k → $38k → $31k")
- Support: open tickets, resolved tickets last 30d
- Payments: failed payment count last 30d
- Engagement: login frequency last 30d (labelled "display only — not used in scoring")

Close behaviour: clicking the × button, pressing Escape, or clicking the backdrop dismisses the modal and returns focus to the row that opened it.

### 6.7 GmvSparkline

Renders a 3-point trend line using a plain inline `<svg>` with a `<polyline>`. No charting library. Points are normalised to the SVG viewport height so all three values fit regardless of magnitude. The line is coloured red if S2 is active, neutral grey otherwise. Raw values are shown as text alongside (e.g. "$42k → $38k → $31k").

```tsx
// Normalise 3 values to SVG y-coordinates within a fixed height
function toPoints(values: [number, number, number], w: number, h: number): string {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1; // avoid divide-by-zero when all values are equal
  const step = w / 2;
  return values
    .map((v, i) => `${i * step},${h - ((v - min) / range) * h}`)
    .join(' ');
}
```

---

## 7. State Flow Diagram

```
merchants.json
     │
     ▼
useMerchants (fetch → validate → score)
     │
     ▼
App state: [scored merchants] + [tierFilter] + [searchQuery] + [selectedMerchant]
     │
     ├──► filtered (useMemo)
     │         │
     │         ├──► SummaryBar (counts from filtered)
     │         └──► MerchantTable (rows from filtered)
     │                    │
     │                    └──► row click → setSelectedMerchant
     │
     └──► MerchantModal (renders when selectedMerchant !== null)
```

---

## 8. Accessibility Notes

- All interactive elements (filter buttons, search input, table rows, modal close button) must be keyboard-navigable.
- Tier badges use colour + text label — never colour alone.
- Modal uses `role="dialog"`, `aria-modal="true"`, `aria-labelledby` pointing to the merchant name heading.
- Focus is trapped inside the modal while open; on close, focus returns to the triggering row.
- Table uses semantic `<table>`, `<thead>`, `<th scope="col">` markup.
- Signal tags include descriptive text (not just icon/colour).

---

## 9. Build & Deploy

```bash
# Install
npm install

# Dev server
npm run dev

# Production build → dist/
npm run build

# Deploy to GitHub Pages (gh-pages branch)
npm run deploy   # runs: vite build && gh-pages -d dist
```

`vite.config.ts` must set `base` to the GitHub Pages repo name:

```ts
export default defineConfig({
  base: '/dashboard-swym/',
  // ...
})
```

---

## 10. What Is Not Designed Here

Consistent with `requirements.md` §8 (Out of Scope):

- No authentication layer
- No data editing UI
- No export/download feature
- No real-time refresh
- No backend or API integration
