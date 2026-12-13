# Specification: Goal-Based Portfolio Planner (Simple MVP)

> This document is for an AI coding agent to implement. Read Section 0 fully before writing any code.

---

## 0. Context and Non-Negotiable Rules

**Application:** Asset Ledger, a personal asset management app that runs entirely in the browser.

**Existing stack (reuse, do not replace):**
- React 19 + TypeScript, Vite 8
- React Router 7 with `HashRouter`
- Dexie 4 / IndexedDB, database name `asset-ledger`, currently schema version 3
- `dexie-react-hooks` (`useLiveQuery`)
- CSS in `src/styles.css` using CSS custom properties
- Shared components: `src/components/ui.tsx`, `src/components/charts.tsx` (hand-written SVG charts)
- i18n: `src/i18n/` with English as default and Vietnamese in `src/i18n/vi.ts`
- Tests: Vitest (unit), Playwright (E2E), `fake-indexeddb` for Dexie
- PWA via `vite-plugin-pwa`
- Backup: versioned JSON (`asset-ledger-backup`, version 3), optionally encrypted

**Mandatory rules:**
1. Do not create a new database. Do not add a backend, accounts, or analytics. Do not send data anywhere.
2. Do not modify real asset data (`assets`, `liabilities`, `activities`, `snapshots`, `quotes`, `tradeFills`). The planner only reads from them.
3. Do not add a chart library. Reuse existing chart components or plain SVG.
4. Do not add new groups to `AssetGroup`. Use the six existing groups (see 3.2).
5. Financial formulas must be pure functions under `src/domain/`, not inside React components.
6. Every user-facing string must exist in both English and Vietnamese.
7. Money is integer VND. Rates are decimals (0.25 = 25%).

---

## 1. Goal

The user enters a target net worth (NAV) and a time horizon, then moves allocation sliders. The app immediately shows:
- Required annual return
- Expected annual return of the current allocation
- Projected NAV after N years versus the target
- Monthly contribution needed if the target is missed
- Estimated risk

The tool is illustrative. It does not execute trades and does not promise returns.

---

## 2. Screen and Flow

Add a "Portfolio Planner" card to the existing Tools page. Route: `/tools/portfolio-planner`. Do not add a primary navigation item.

One screen with three areas, top to bottom:

### 2.1 Area A: Goal

| Field | Type | Default | Rule |
|---|---|---|---|
| Current NAV | VND | Derived from ledger: total assets − total liabilities | Include a "Reset to current" button |
| Target NAV | VND | 5,000,000,000 | Greater than 0 |
| Target type | choice | "Today's purchasing power" | Two options: "Today's purchasing power" or "Nominal (future amount)" |
| Years | integer | 5 | 1 to 40 |
| Inflation | % | 5% | 0% to 30% |
| Monthly contribution | VND | 0 | Not negative |

**Target conversion:**
- If type is "Today's purchasing power":
  `Nominal target = Entered target × (1 + inflation)^N`
- If type is "Nominal":
  `Nominal target = Entered target`

Always show both values: "Nominal target: X" and "Equivalent today: Y".

Below this area, show a note: "Inflation and returns are estimates, not forecasts."

### 2.2 Area B: Allocation (6 sliders)

The scenario selector was removed. Each group now has its own expected-return input, and those values drive the projection.

Six slider rows, in this order:

| Vietnamese label | English label | Matching `AssetGroup` | Slider? |
|---|---|---|---|
| Vàng | Gold | `gold` | Yes |
| Tiền mặt | Cash | `cash` | Yes |
| Tiết kiệm | Savings | `savings` | Yes |
| Cổ phiếu | Stocks | `stocks` | Yes |
| Bất động sản | Real estate | `realEstate` | Yes |
| Khác (gồm trái phiếu) | Other (incl. bonds) | `other` | Yes |

**Slider rules:**
- Each slider is draggable, step 1%, range 0–100%.
- Each slider is capped at the remaining headroom. The combined allocation never exceeds 100%; when the total is 100%, a slider can only decrease, so another group must be reduced before increasing a different one.
- When the total reaches 100%, show: "Allocation reached 100%."
- When the total is below 100%, show how much is not yet allocated. Unallocated NAV is treated as cash (0%/year) in the projection.
- Every row has a small `?` button that expands a short explanation for that group.
- Each row shows % and amount: `share × investable NAV`.
- Each row has a second slider for that group's expected return, range 0–100%/year, on the same row as the allocation slider and one-third its length. The current return is shown above that slider.
- Rows are separated by a thin divider line.
- The per-group returns feed the expected return, projection, and volatility calculations and are saved with the configuration.
- Under the "Other" row, the help text explains that it includes bonds, funds, and other assets and that the default expected return follows government bonds.

**Desired return and plan rating:**
- Add a "Desired return (%/year)" field to the allocation area. It is the annual return the user hopes to earn and may be empty.
- When entered, compare it with the allocation's expected return (4.2). If it is more than 0.5 percentage point above that return, rate the plan **Risky**; otherwise rate it **Neutral**.
- Show the rating as a badge next to the field and as a result metric with an explanation.
- The desired return is used only for the rating. Projections use the per-group expected returns above.

**Initial allocation:** Derived from the ledger. For each group, `share = group value / total active assets (archived excluded)`. Groups with no value are 0.

**"Reset to ledger" button:** Restores the allocation derived from the ledger.

### 2.3 Area C: Results (update live while dragging)

Show these in order:

1. **Required return (%/year):** see 4.1.
2. **Expected return of allocation (%/year):** see 4.2.
3. **Projected NAV after N years:** see 4.3.
4. **Gap to target:** `Projected NAV − Nominal target`. Green if not negative, red if negative.
5. **Monthly contribution needed:** shown only when the gap is negative. See 4.4.
6. **Estimated volatility (%/year):** see 4.5.
7. **Scenario rating:** Neutral or Risky, shown when the expected return is entered. See 2.2.
8. **Bad-case drawdown estimate:** see 4.6.
9. **Line chart:** NAV for each year from 0 to N, with a dashed target line. Show one expected projection computed from the per-group returns. Update on any change to allocation or returns.

**Status messages:**
- Met: "With this allocation, the target is achievable." (green)
- Not met: "With this allocation and these assumptions, the target is not met." (red), plus item 5 if applicable.
- Cannot compute (e.g., current NAV is 0): "Not enough data to calculate," with the reason.

**Footer (always visible):**
- "This is an illustrative model based on assumptions. It is not a forecast or a guarantee of returns."
- "Real estate and gold are not quickly convertible to cash. Transaction costs and taxes are not included."

---

## 3. Data

### 3.1 State on screen

Only one configuration is stored per user. No version history.

```ts
interface PlannerConfig {
  version: 1
  targetNav: number            // VND, entered
  targetMode: 'real' | 'nominal'
  years: number
  inflationRate: number        // 0.05 = 5%
  monthlyContribution: number  // VND
  scenario: 'bear' | 'base' | 'bull' | 'custom'
  allocation: Record<'gold' | 'cash' | 'savings' | 'stocks' | 'realEstate' | 'other', number> // shares, 0..1, sum <= 1
  desiredReturn: number | null // user's expected annual return for scenario rating
  returns: Record<PlannerGroup, number>       // expected return in use, annual, decimal
  volatility: Record<PlannerGroup, number>    // decimal
  correlation: number          // rho, 0..1
  updatedAt: string            // ISO
}

type PlannerGroup = 'gold' | 'cash' | 'savings' | 'stocks' | 'realEstate' | 'other'
```

- Store in a new Dexie table `plannerConfig` (single row, `id = 'default'`), or in `settings`. If a new table is created, bump the `asset-ledger` schema version.
- On opening the page, load the saved per-group returns; new configurations start from the base-case defaults. Changing the allocation does not change the returns.
- Older configurations without `other` or `desiredReturn` load with `other = 1 − sum of the five ledger groups` and `desiredReturn = null`.
- Missing or invalid per-group returns fall back to the base-case defaults.

**Note:** The base-case returns in 3.3 are only the starting values. Editing a per-group return changes the saved values in use and does not mutate the defaults table.

### 3.2 Mapping to AssetGroup

- `gold` → `gold`
- `cash` → `cash`
- `savings` → `savings`
- `stocks` → `stocks`
- `realEstate` → `realEstate`
- `other` → `other`

The ledger's `other` group covers bonds and other assets. Do not add a `bonds` group to `AssetGroup`.

### 3.3 Default returns by scenario (nominal, %/year)

| Group | Bearish | Base | Bullish | Notes |
|---|---|---|---|---|
| gold | 0 | 6 | 10 | Gold had a long flat period (2016–2018), then a sharp rise (2020–2022) |
| cash | 0 | 0 | 0 | No return. Inflation erodes value |
| savings | 4.5 | 6 | 7 | Counter rates for 12-month terms are roughly 5–6%/year; many banks have cut below 6% |
| stocks | 0 | 9 | 14 | VN-Index grew about 6.4%/year over 2010–2019 (price index); about 12%/year over 2015–2019. Base case includes estimated dividends |
| realEstate | 0 | 7 | 10 | Prices rose about 59% over 5 years, but rental yield is about 4%; after costs and illiquidity |
| other | 1 | 5 | 7 | Vietnamese 10-year government bond yield around 4.4%/year (October 2026) |

**Note for users:** These are starting points. Each group's expected return is editable in the planner, and the edited values drive the projection.

### 3.4 Default volatility and correlation

| Group | Volatility (%/year) |
|---|---|
| gold | 18 |
| cash | 0 |
| savings | 0 |
| stocks | 25 |
| realEstate | 10 |
| other | 6 |

- Default `correlation`: **0.5**.
- Volatility and correlation are internal simplifying assumptions. They are not exposed in the UI.

---

## 4. Formulas

Notation:
- `P` = current investable NAV (current NAV, since the planner treats the full NAV as invested. See 4.7.)
- `T` = nominal target
- `N` = years
- `w_i` = share of group i (decimal)
- `r_i` = expected return of group i (annual, decimal)
- `σ_i` = volatility of group i

### 4.1 Required return (no additional contributions)

`r_req = (T / P)^(1/N) − 1`

Condition: `P > 0` and `T > 0`. If `P ≤ 0`, show "Not enough data to calculate." If `T ≤ P`, `r_req` may be negative; display it normally.

When `monthlyContribution > 0`, do not use the formula above. Instead, solve for the annual rate `r_req` by bisection over [−0.99, 5], such that projected NAV with the monthly contribution equals `T`. Converge in 100 iterations or fewer, with error < 1 VND. If it does not converge, show "Cannot calculate."

### 4.2 Expected return of allocation

`r_p = Σ w_i × r_i`

`w_i` are the six stored shares. Any unallocated remainder (`1 − Σ w_i`) earns 0%/year, as if held in cash.

When the user enters an expected return, rate the scenario:
- `desiredReturn > r_p + 0.005` → **Risky**
- otherwise → **Neutral**

The rating uses the returns of the selected scenario and does not change the projection.

### 4.3 Projected NAV after N years

Convert annual to monthly: `m = (1 + r_p)^(1/12) − 1`. If `r_p = −1`, show "Cannot calculate."

With `n = 12 × N` and contribution `C` at **end of month** (the MVP uses end-of-month timing):

`NAV(n) = P × (1 + m)^n + C × ((1 + m)^n − 1) / m`

When `m = 0`: `NAV(n) = P + C × n`.

**Note:** In the MVP, `r_p` is applied to the whole portfolio, not per group. This is a deliberate assumption (periodic rebalancing).

**Chart:** Compute `NAV(k)` for `k = 0, 12, 24, …, n` for each of the three scenarios. The scenarios differ in `r_i`, so their `r_p` differ.

### 4.4 Monthly contribution needed

When `NAV(n) < T`, solve for `C*` such that `NAV(n) = T`:

`C* = (T − P × (1 + m)^n) × m / ((1 + m)^n − 1)`

When `m = 0`: `C* = (T − P) / n`.

Round up to the nearest 1,000 VND.

**Worked check (must be in tests):**
- P = 1,000,000,000, N = 5, inflation 5%, type "Today's purchasing power" → T = 1,276,281,563 × 5 = **6,381,407,815** (nominal).
- `r_p = 9%`, `m = 0.0072074`, `(1 + m)^60 = 1.538624`.
- `C* ≈ 64,800,000` VND/month (≈ 65 million).
- Check with `r_p = 8%` and nominal T = 5,000,000,000: `C* ≈ 48,400,000`.

### 4.5 Portfolio volatility

`σ_p² = (1 − ρ) × Σ(w_i² × σ_i²) + ρ × (Σ(w_i × σ_i))²`

`σ_p = √σ_p²`

Checks:
- 100% stocks: `σ_p = 25%`.
- 100% stocks, ρ = 0: `σ_p = 25%` (one group, same result).
- 50% stocks + 50% gold, ρ = 1: `σ_p = 0.5 × 25% + 0.5 × 18% = 21.5%`.
- 50% stocks + 50% gold, ρ = 0: `σ_p = √(0.25 × 0.0625 + 0.25 × 0.0324) ≈ 15.4%`.

### 4.6 Bad-case drawdown estimate

Apply a 1.65-sigma one-sided shock to each group, used as an illustrative estimate:

`ΔNAV% = Σ(w_i × (−1.65 × σ_i))`

Display: "If markets fall sharply in line with the volatility assumptions, NAV could fall by about X%." This is not a max drawdown, not a probability, and not a forecast. The footnote must say so.

If all `σ_i = 0`, show 0%.

### 4.7 Debt and non-invested assets

The MVP assumes the full NAV is allocated by the chosen shares. Liabilities are already deducted in current NAV, so no further handling is needed. State this in the footer: "Assumes the full NAV is allocated according to the chosen shares."

---

## 5. Testing

### 5.1 Unit tests (pure functions in `src/domain/`)

- Target conversion from purchasing power to nominal, with inflation 0% and 5%.
- `r_req` with P = 1 bn, T = 5 bn, N = 5: result ≈ 38.0%.
- `r_req` with purchasing-power target 5 bn, inflation 5%: result ≈ 44.9%.
- `r_p` for a sample allocation.
- `NAV(n)` with m = 0 and m > 0.
- `C*` for the example in 4.4 (tolerance ≤ 1 million VND).
- Volatility cases in 4.5.
- Six shares summing above 100% → function returns an error, no calculation.
- Dragging a slider clamps the share to the remaining headroom; at 100% it cannot grow.
- An allocation below 100% reports the unallocated remainder.
- Plan rating: a desired return above the allocation expectation is risky; equal or lower is neutral.
- Editing a per-group return changes the allocation's expected return and projection.
- Old records without `other` load with `other = 1 − sum of the five ledger groups`.
- Target below current NAV → `r_req` negative, no error.

### 5.2 Component tests

- Dragging any slider updates the total and the 100% notice.
- Editing a per-group return updates the expected return and projection but not the allocation.
- "Reset to ledger" restores the allocation from the ledger.
- At 100%, increasing a slider is blocked until another group is reduced.
- The `?` button expands and collapses the explanation for a group.
- Entering a desired return updates the Neutral/Risky badge and result metric.

### 5.3 E2E (Playwright)

- Open Tools, click the Portfolio Planner card.
- Enter a target, drag sliders, verify results.
- Reload the page; configuration persists.
- Real asset data is unchanged after using the planner (compare before and after).

### 5.4 Backup

- New backups include planner configuration (when present).
- Restoring an older backup without planner data does not fail; the planner uses defaults.
- Delete-all also clears planner configuration.

---

## 6. Localization

- All labels, buttons, warnings, and notes must exist in `src/i18n/` English and `src/i18n/vi.ts`.
- Money uses the app's existing formatting (Vietnamese uses dot as thousands separator).
- Percentages use a decimal comma in Vietnamese, e.g., "9,0%".

---

## 7. Acceptance Criteria

1. The Portfolio Planner card appears on the Tools page and `/tools/portfolio-planner` opens.
2. Every formula in Section 4 has unit tests, including the worked checks.
3. Dragging a slider updates results immediately, without a button.
4. The three scenario buttons change returns but not the allocation.
5. All six groups use sliders, the total never exceeds 100%, and reaching 100% shows the completion notice.
6. When the target is not met, the monthly contribution needed is shown.
7. The chart shows all three scenarios and the target line.
8. The disclaimer footer is always visible.
9. Full English and Vietnamese localization.
10. Real asset data is never modified.
11. Backup and restore work and are compatible with older versions.
12. Works offline (PWA).
13. `npm run typecheck`, `npm test`, and `npm run build` all pass.

---

## 8. Out of Scope (Not in MVP)

- Automatic optimization of allocation
- Full correlation matrix between groups
- Monte Carlo simulation and probability of reaching the target
- Path-based maximum drawdown
- Allocation by individual stock ticker
- Year-varying returns or varying inflation
- Taxes and transaction fees
- Saving and comparing multiple scenarios
- Adding new groups to `AssetGroup`
- Executing trades or creating activities

