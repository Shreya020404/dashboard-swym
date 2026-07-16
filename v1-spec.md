# Merchant Churn-Risk Dashboard — v1 Spec

This is a plain-language summary of the approved project spec. It covers the three things you need to know before building: what a merchant record looks like, which signals indicate churn risk and why, and how the data is stored and loaded.

---

## 1. Merchant Record Shape

Every merchant is represented as a single JSON object. The full dataset is a file with a top-level reference date and an array of these objects.

### Dataset file

```json
{
  "as_of_date": "2024-07-01",
  "merchants": [ ...merchant objects... ]
}
```

`as_of_date` is the fixed reference date used for all date-based calculations. It is set when the dataset is exported, not derived from the browser clock, so risk scores are the same regardless of when or where the dashboard is opened.

### Merchant object

| Field | Type | Description |
|---|---|---|
| `merchant_id` | string | Unique identifier |
| `name` | string | Display name |
| `signup_date` | ISO 8601 date | When the merchant joined |
| `last_transaction_date` | ISO 8601 date | Date of their most recent transaction |
| `monthly_gmv_trend` | array of 3 numbers | Absolute GMV in USD for the last 3 months. Index 0 = oldest, index 2 = most recent |
| `open_support_tickets` | integer ≥ 0 | Support tickets currently open at export time |
| `resolved_support_tickets_last_30d` | integer ≥ 0 | Tickets resolved in the past 30 days. Stored for display context only — not used in scoring |
| `failed_payment_count_last_30d` | integer ≥ 0 | Number of failed payment attempts in the past 30 days |
| `login_frequency_last_30d` | integer ≥ 0 | Number of login events in the past 30 days. Stored for display context only — not used in scoring |

GMV values are always in USD. The trend is compared within each merchant's own history only — no cross-merchant GMV comparison is done.

---

## 2. Churn Risk Signals

Four signals are tracked. Each is evaluated independently per merchant, and a merchant can have multiple signals active at the same time.

### S1 — Transaction Inactivity

**Condition:** days between `as_of_date` and `last_transaction_date` is greater than 21.

**Why it indicates risk:** A merchant who hasn't transacted in over three weeks has meaningfully disengaged from the platform. This is a direct behavioural signal — they are not using the product. It is treated as Medium risk on its own (could be seasonal) but escalates to High when combined with other signals.

---

### S2 — GMV Decline

**Condition:** `monthly_gmv_trend[2] < monthly_gmv_trend[1]` AND `monthly_gmv_trend[1] < monthly_gmv_trend[0]` — i.e. revenue has fallen in each of the last two consecutive months.

**Why it indicates risk:** A single down month can be noise. Two consecutive declining months is a trend — the merchant's volume on the platform is contracting, which is a leading indicator of eventual disengagement or departure. A QBR or growth conversation is the right response before the decline accelerates.

---

### S3 — Failed Payments

**Condition:** `failed_payment_count_last_30d` is greater than 2.

**Why it indicates risk:** Payment failures create friction that directly blocks transactions. Merchants who hit repeated failures often disengage silently rather than asking for help — they just stop using the platform. This signal is treated as High risk on its own regardless of other signals, because it is both urgent and directly fixable (prompt the merchant to update their payment method).

---

### S4 — Unresolved Support Backlog

**Condition:** `open_support_tickets` is 2 or more.

**Why it indicates risk:** A growing pile of unresolved issues signals that a merchant is experiencing ongoing pain with no relief. When merchants feel unsupported, churn follows. The signal uses open (unresolved) tickets rather than raw ticket volume because a high volume of resolved tickets is actually healthy — it means problems are being addressed.

---

## 3. How Merchant Data Is Persisted

There is no backend, database, or server of any kind.

All merchant data lives in a single static file — `merchants.json` — committed directly to the repository alongside the application code. The file is bundled into the build and served as a static asset from GitHub Pages.

When the dashboard loads in a browser, it fetches this file, validates each record against the expected schema, and computes all risk scores client-side. No data is written, updated, or sent anywhere. Scores exist only in memory for the duration of the browser session.

To update the data, a new version of `merchants.json` is committed and the app is redeployed. There is no runtime editing capability.
