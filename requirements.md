# Merchant Churn-Risk Dashboard — Requirements

_Last updated: all open questions resolved. Spec is complete._

---

## 1. Overview

A static, client-side-only web application that ingests a bundled merchant dataset, computes churn-risk scores, classifies merchants into risk tiers, and surfaces a prioritised, actionable list for account managers. No backend, no server, no database. Deployable to GitHub Pages as a single build artifact.

---

## 2. Scope & Constraints

| Constraint | Detail |
|---|---|
| Deployment target | GitHub Pages (static hosting only) |
| Runtime | Browser only — no Node.js server, no API routes |
| Data source | Static `merchants.json` bundled at build time |
| Framework | HTML/CSS/JS or React (no server-side rendering) |
| External network calls | None — all computation is client-side |
| Dataset scale | Small (no virtualised rendering required) |

---

## 3. Merchant Record Shape

Each merchant object must conform to the following schema. The dataset file must also include a top-level `as_of_date` field used as the reference date for all signal computations.

### 3.1 Dataset file structure

```json
{
  "as_of_date": "ISO 8601 date string",
  "merchants": [ ...merchant objects... ]
}
```

### 3.2 Merchant object

```json
{
  "merchant_id": "string (unique)",
  "name": "string",
  "signup_date": "ISO 8601 date string",
  "last_transaction_date": "ISO 8601 date string",
  "monthly_gmv_trend": [number, number, number],
  "open_support_tickets": "integer ≥ 0",
  "resolved_support_tickets_last_30d": "integer ≥ 0",
  "failed_payment_count_last_30d": "integer ≥ 0",
  "login_frequency_last_30d": "integer ≥ 0"
}
```

**Field notes:**

- `monthly_gmv_trend` — ordered array of 3 absolute GMV values (e.g. USD). Index 0 = oldest month, index 2 = most recent month.
- `open_support_tickets` — count of support tickets currently open (not yet resolved) at the time of dataset export.
- `resolved_support_tickets_last_30d` — count of tickets resolved in the past 30 days. Stored for display context; not used in signal scoring.
- `login_frequency_last_30d` — number of login events in the past 30 days. Display-only; not used in risk scoring (no per-merchant baseline exists to judge against).
- `as_of_date` — the fixed reference date for all "days since" computations. Ensures scores are reproducible regardless of when the dashboard is opened.

**Currency note:** `monthly_gmv_trend` values are in USD for this version. S2 (GMV Decline) only ever compares a merchant's own GMV across consecutive months — it never compares one merchant's GMV against another's — so currency mismatch is not a scoring concern. Cross-merchant GMV comparison is explicitly out of scope.

---

## 4. Churn Risk Signals

Each signal is evaluated independently per merchant. A merchant may have multiple signals active simultaneously.

| Signal ID | Name | Condition | Rationale |
|---|---|---|---|
| S1 | Transaction Inactivity | `(as_of_date − last_transaction_date) > 21 days` | Direct disengagement — merchant has stopped transacting |
| S2 | GMV Decline | `monthly_gmv_trend[2] < monthly_gmv_trend[1]` **AND** `monthly_gmv_trend[1] < monthly_gmv_trend[0]` | Two consecutive months of falling revenue |
| S3 | Failed Payments | `failed_payment_count_last_30d > 2` | Payment friction frequently precedes silent churn |
| S4 | Unresolved Support Backlog | `open_support_tickets >= 2` | Accumulated unresolved pain; resolution rate is not improving |

`days_since_last_transaction` is computed as the whole-day difference between `as_of_date` and `last_transaction_date`.

---

## 5. Risk Tier Classification

### 5.1 Tier Definitions

Tier assignment uses the following ordered rules, evaluated top-to-bottom. The first matching rule wins.

| Priority | Tier | Condition |
|---|---|---|
| 1 | **High** | S3 (Failed Payments) is active — regardless of other signals |
| 2 | **High** | 2 or more of {S1, S2, S4} are active simultaneously |
| 3 | **Medium** | Exactly 1 of {S1, S2, S3, S4} is active (and rule 1 did not match) |
| 4 | **Low** | No signals active |

**Rationale:** Failed payments alone escalate to High because they are urgent and directly fixable. Transaction inactivity alone stays Medium because it may be seasonal rather than a true churn indicator.

### 5.2 Recommended Next-Step Actions

When multiple signals are active, the recommended action is determined by the **highest-priority active signal** (the dominant signal), using priority order: **S3 > S1 > S2 > S4**.

The action text differs by tier, not just by signal — the same signal produces a more urgent action at High than at Medium. The full mapping is:

| Signal | High tier action | Medium tier action |
|---|---|---|
| S3 — Failed Payments | Trigger payment method update flow immediately | Send in-app prompt to review and update payment method |
| S1 — Transaction Inactivity | Assign to CSM for urgent 1:1 outreach; offer reactivation incentive or credit | Send automated re-engagement email with product highlights and usage tips |
| S2 — GMV Decline | Schedule Quarterly Business Review (QBR) call within 5 business days | Share GMV benchmarking report for their category; offer growth consultation call |
| S4 — Support Backlog | Escalate all open tickets to Tier-2 support; do not proceed with renewal conversation until resolved | Assign a dedicated support contact; follow up on each open ticket within 48 hours |

**Low tier (no active signals):** No action required — monitor on next refresh cycle.

This matrix is the authoritative source for action text. The engine implementation must use it exactly — action strings must not be inferred or paraphrased.

---

## 6. Functional Requirements

### 6.1 Data Loading

- **WHEN** the application initialises, **THE SYSTEM SHALL** load `merchants.json` from the bundled assets and parse it without requiring user interaction.
- **WHEN** `merchants.json` is missing or cannot be parsed as valid JSON, **THE SYSTEM SHALL** display a descriptive error message identifying the failure; it shall not render a blank or broken dashboard.
- **WHEN** a merchant record is missing a required field or contains a value of the wrong type, **THE SYSTEM SHALL** skip that record and display a non-blocking warning listing the skipped `merchant_id` values.
- **WHEN** the parsed merchant array contains zero valid records, **THE SYSTEM SHALL** display an empty-state message rather than a blank layout.

### 6.2 Risk Score Computation

- **WHEN** a merchant record is loaded, **THE SYSTEM SHALL** evaluate all four signals (S1–S4) and record which are active for that merchant.
- **WHEN** computing S1, **THE SYSTEM SHALL** use `as_of_date` from the dataset file as the reference date, not the browser's current clock.
- **WHEN** computing S2, **THE SYSTEM SHALL** treat `monthly_gmv_trend[0]` as the oldest month and `monthly_gmv_trend[2]` as the most recent month.
- **WHEN** computing S4, **THE SYSTEM SHALL** use the `open_support_tickets` field, not `resolved_support_tickets_last_30d`.
- **THE SYSTEM SHALL** assign each merchant to exactly one risk tier (High, Medium, or Low) by evaluating the rules in §5.1 in priority order.
- **THE SYSTEM SHALL** assign each merchant exactly one recommended next-step action by applying the signal priority order defined in §5.2.
- **WHILE** the application is open, **THE SYSTEM SHALL NOT** recompute risk scores automatically. Scores reflect the dataset at load time.

### 6.3 Dashboard Display

- **WHEN** the dashboard renders, **THE SYSTEM SHALL** display all valid merchants sorted by risk tier descending (High → Medium → Low).
- **WHEN** two merchants share the same risk tier, **THE SYSTEM SHALL** sort them by active signal count descending, then alphabetically by `name` as the final tiebreaker.
- **FOR EACH** merchant in the list, **THE SYSTEM SHALL** display: merchant name, risk tier badge (colour-coded: High = red, Medium = amber, Low = green), all active signal labels, and the recommended next-step action text.
- **WHEN** a merchant entry is selected, **THE SYSTEM SHALL** open a modal dialog displaying the full merchant detail: `signup_date`, `last_transaction_date`, days since last transaction, `monthly_gmv_trend` values (sparkline or inline numeric), `open_support_tickets`, `resolved_support_tickets_last_30d`, `failed_payment_count_last_30d`, and `login_frequency_last_30d`.
- **WHEN** the modal is open, **THE SYSTEM SHALL** provide a clearly labelled close control (button or backdrop click) that returns focus to the triggering merchant row.

### 6.4 Filtering and Search

- **WHEN** the user activates a risk tier filter (High / Medium / Low / All), **THE SYSTEM SHALL** update the visible merchant list to show only merchants matching that tier.
- **WHEN** the user types in the search field, **THE SYSTEM SHALL** filter the merchant list in real time by `name`, using case-insensitive partial matching.
- **WHEN** both a tier filter and a search term are active, **THE SYSTEM SHALL** apply both constraints together (AND logic — a merchant must satisfy both to appear).
- **WHEN** the user clears all filters, **THE SYSTEM SHALL** restore the full sorted merchant list.

### 6.5 Summary Metrics

- **WHEN** the dashboard renders, **THE SYSTEM SHALL** display aggregate counts reflecting the currently visible (filtered) merchant list: total visible, count in High tier, count in Medium tier, count in Low tier.
- **WHEN** the active filters change, **THE SYSTEM SHALL** update all four summary counts to match the new filtered result set.

---

## 7. Non-Functional Requirements

- **THE SYSTEM SHALL** complete all risk computations and render the initial merchant list within 2 seconds on a mid-range device.
- **THE SYSTEM SHALL** function without error on the latest stable releases of Chrome, Firefox, and Safari.
- **THE SYSTEM SHALL** be deployable to GitHub Pages by running a single build command and committing the output directory to the Pages branch.
- **THE SYSTEM SHALL** meet WCAG 2.1 Level AA for all interactive controls, data tables, and colour-coded tier badges (colour alone must not be the only differentiator — badges must also carry a text or icon label).

---

## 8. Out of Scope

The following are explicitly excluded:

- Any backend service, database, or API endpoint
- User authentication or role-based access control
- Runtime data editing or merchant record updates from the UI
- Real-time data refresh, polling, or WebSocket connections
- Email, SMS, or push notification dispatch
- PDF or CSV export

> **Note:** Client-side CSV export of the filtered merchant list is achievable with no backend and low effort. Not in scope for this version but easy to add later.

---

## 9. Open Questions

All questions are resolved. No open items remain.
