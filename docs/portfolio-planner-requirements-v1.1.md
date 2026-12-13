# Portfolio Planner — Repository-Aligned Requirements

> **Project:** Asset Ledger  
> **Module:** Portfolio Planner  
> **Specification:** 1.1 — repository-aligned revision  
> **Date:** 2026-12-13  
> **Planning approach:** Goal-based  
> **Asset scope:** All asset records currently supported by Asset Ledger  
> **Portfolio construction:** Manual and automatic  
> **Implementation status:** Requirements for coding-agent implementation

---

## 1. Purpose

Portfolio Planner extends the existing Asset Ledger application. It helps the user plan how to allocate investable assets to pursue a target net worth (NAV) by a target date, while making assumptions, constraints, and risks explicit.

The module must answer:

1. What return is required to reach the target net worth?
2. Which allocation of currently investable assets could support that goal?
3. How does the proposed allocation behave under Bull, Base, and Bear assumptions?
4. What are the differences between current and target allocations?
5. What actions could move the current portfolio toward the target allocation?
6. Is the goal feasible under the assumptions and constraints entered by the user?

The planner is an analytical tool. It must not execute trades or mutate actual assets, liabilities, activities, or trade fills.

---

## 2. Repository Analysis — Existing Architecture

The implementation agent must treat the following as findings from the supplied repository archive. Re-check the live repository before coding in case it has changed.

### 2.1 Existing stack

| Area | Existing implementation | Requirement for this module |
|---|---|---|
| UI | React 19 + TypeScript | Use existing React and TypeScript patterns |
| Build | Vite 8 | Keep existing Vite build |
| Routing | React Router 7 with `HashRouter` | Add a hash route; do not introduce another router |
| Persistence | Dexie 4 / IndexedDB | Extend the existing `asset-ledger` database |
| Reactive queries | `dexie-react-hooks` | Use `useLiveQuery` where appropriate |
| Styling | Existing `src/styles.css`, CSS custom properties | Reuse existing design tokens and components |
| UI components | `src/components/ui.tsx`, shared forms/cards/dialogs | Reuse existing components |
| Charts | Custom SVG/chart components in `src/components/charts.tsx` | Extend/reuse existing chart conventions; do not add a chart framework by default |
| Localization | `src/i18n/`, English keys and `src/i18n/vi.ts` | Add all user-facing strings to both locales |
| Tests | Vitest and Playwright | Add domain/unit tests and workflow coverage |
| PWA | `vite-plugin-pwa` / Workbox | Keep module compatible with offline PWA |
| Backups | Versioned JSON envelope, optional encrypted backup | Extend the existing backup format and restore flow |

### 2.2 Existing database

The current Dexie database is named `asset-ledger`. It currently has these tables:

- `assets`
- `liabilities`
- `activities`
- `snapshots`
- `quotes`
- `tradeFills`
- `settings`
- `handles`

The current Dexie schema is version 3.

**Do not create another IndexedDB database.** Add planner tables to the existing `AssetLedgerDB` and introduce a Dexie schema version increment.

### 2.3 Existing asset model

The existing `AssetGroup` values are exactly:

- `cash`
- `savings`
- `stocks`
- `gold`
- `realEstate`
- `other`

Each `Asset` has an ID, name, group, current value in whole VND, optional quantity/unit/pricing fields, optional stock symbol and sector, archive state, and timestamps.

The existing model does **not** currently define separate `bonds`, `ETFs`, or `funds` asset groups. Do not add these groups as part of this module unless the wider Asset Ledger data model and every dependent UI/calculation are deliberately extended in a separate change.

For this module, use the existing six groups. Individual holdings in `other` can represent assets that do not fit the existing groups. Do not silently reinterpret existing asset records.

### 2.4 Existing liability and net-worth model

- `Liability` records have `shortTerm` / `longTerm` terms and an outstanding amount in whole VND.
- `balanceSheetOf(assets, liabilities)` in `src/domain/netWorth.ts` calculates total asset value, total liabilities, and net worth.
- `totalsOf(assets)` ignores archived assets and groups current values by the existing `AssetGroup`.
- Asset allocation in `allocationOf()` is based on total asset value, not net worth.
- `buildSnapshot()` creates a group-level snapshot and subtracts liabilities from total assets.

**Important distinction:** Existing snapshots store aggregate values by asset group. They do not preserve the individual asset records needed for per-holding investability settings and detailed action planning. A planner baseline must therefore capture a detailed immutable copy of active holdings and liabilities; an existing `Snapshot` alone is insufficient for this purpose.

### 2.5 Existing portfolio risk tool

`src/domain/portfolioRisk.ts` and `src/pages/PortfolioRisk.tsx` currently provide:

- Stock exposure by ticker.
- Stock exposure by sector.
- Stock share of net worth.
- A stock-price stress test that changes stock values while keeping other assets and liabilities unchanged.

This is a stock concentration and single-factor stress tool. It is **not** a general asset-allocation optimizer and does not currently calculate covariance-based portfolio volatility, correlations, or risk contribution.

Requirements:

- Preserve the existing Portfolio Risk tool and its behavior.
- Reuse its existing domain calculations only where their semantics match.
- Do not replace or overload its current stock-only stress test with the new planner's multi-asset planning logic.
- Link to or cross-reference the existing tool where useful, but keep the Portfolio Planner as a separate workflow.

### 2.6 Existing backup behavior

The current backup format is `asset-ledger-backup`, version 3. `BackupData` includes assets, liabilities, activities, snapshots, quotes, trade fills, and preferences.

Backup collection, validation, restore, and delete-all operations are implemented in the existing database/backup modules.

Requirements:

- Extend the existing backup data structure with planner records.
- Increment the backup version when the new fields are introduced.
- Continue accepting supported older backup versions.
- Treat missing planner arrays in older backups as empty arrays.
- Include planner tables in backup collection, restore transactions, database-empty checks, data counts, and delete-all behavior where appropriate.
- Preserve the existing encrypted backup envelope mechanism. Do not create a separate planner backup mechanism.
- Test restore from a version-3 backup and from a new backup containing planner records.

### 2.7 Existing application navigation and UI

- Main routes are declared in `src/App.tsx`.
- The application uses `Layout` in `src/components/Layout.tsx`.
- The primary navigation has Overview, Assets, Activity, Reports, Tools, and Settings.
- The Tools landing page is `src/pages/Tools.tsx`.
- Existing tools are routed below `/tools/...`.
- The app uses the existing `Card`, `Field`, `PageHeader`, `Money`, chart, toast, and dialog patterns.
- English is the default translation dictionary; Vietnamese translations are in `src/i18n/vi.ts`.

Requirements:

- Add Portfolio Planner as a tool card on the existing Tools page.
- Add route `/tools/portfolio-planner`.
- Do not add a new primary navigation item unless explicitly requested.
- Reuse existing page headers, cards, forms, dialogs, responsive styles, locale formatting, and toast feedback.
- Follow existing mobile layout rules.
- Do not introduce a new component library or CSS framework.

### 2.8 Security and privacy boundary

The application stores user data locally. The optional password feature gates the UI and encrypts backup files; it does not encrypt IndexedDB records themselves.

The Portfolio Planner must:
- Perform calculations locally.
- Not upload portfolio records or planning assumptions.
- Not introduce a hosted database, account service, or analytics service.
- Not send user data to quote providers.
- Avoid representing the existing UI lock as encryption of the IndexedDB database.

---

## 3. Scope and Product Rules

### 3.1 Supported assets

Use the existing `AssetGroup` categories:

| Existing group ID | Display meaning |
|---|---|
| `cash` | Cash |
| `savings` | Savings / bank deposits |
| `stocks` | Stocks |
| `gold` | Gold |
| `realEstate` | Real estate |
| `other` | Other assets |

All active assets may contribute to Total NAV. The user must decide which individual holdings are investable.

### 3.2 Three portfolio values

The module must distinguish:

1. **Total NAV / Net Worth** = active asset values minus outstanding liabilities.
2. **Investable Asset Value** = sum of active assets marked investable.
3. **Liquid Asset Value** = sum of active assets classified as liquid according to planner settings.

Do not call total assets “NAV” when liabilities have not been deducted. Use the existing `balanceSheetOf()` semantics for net worth.

### 3.3 Investability is holding-specific

The current `Asset` model has no investable flag. Do not add an `isInvestable` field to the core `Asset` model for the planner MVP unless there is a separate product decision to make investability a global Asset Ledger property.

Instead, store a planner-specific policy for each holding in the plan's baseline snapshot:

- `investable: boolean`
- `liquidity: high | medium | low`
- Optional exclusion reason/note.

This allows the same asset to be treated differently in different plans without changing the actual Asset Ledger record.

Suggested defaults are only initial UI defaults and must be editable:
- Cash: investable, high liquidity.
- Savings: investable, high or medium liquidity.
- Stocks: investable, high liquidity.
- Gold: investable, medium liquidity.
- Real estate: non-investable, low liquidity.
- Other: ask the user or default to non-investable.

Do not silently apply these defaults to existing records without showing the user the classification.

### 3.4 Goal-based planning model

The goal is defined against **Total NAV / Net Worth**. Allocation weights are defined only against **Investable Asset Value**.

For the MVP, non-investable assets and liabilities are held constant in projections unless a future feature explicitly models their changes.

Therefore:

`Projected Total NAV = Projected Investable Portfolio Value + Baseline Non-investable Asset Value - Baseline Liabilities`

External contributions are added to the investable portfolio. Internal transfers between existing Asset Ledger assets are not new contributions to Total NAV.

If the target cannot be reached under current assumptions, show the gap and the cause. Never manufacture an allocation or imply that a simulated return is guaranteed.

---

## 4. User Stories

- **US-01:** Create multiple independent financial plans.
- **US-02:** Capture active assets and liabilities from Asset Ledger as a plan baseline.
- **US-03:** Classify each holding as investable or non-investable without mutating the original asset.
- **US-04:** Set target net worth, target date, inflation assumption, and external contributions.
- **US-05:** Define risk limits and asset-class assumptions.
- **US-06:** Create a manual target allocation.
- **US-07:** Generate an automatic allocation when a feasible solution exists.
- **US-08:** Compare Bull, Base, and Bear projections.
- **US-09:** Review allocation concentration and hypothetical stress-test results.
- **US-10:** Compare current investable allocation with target allocation.
- **US-11:** Generate a non-executable buy/sell/hold action plan.
- **US-12:** Save, duplicate, rename, and compare scenarios.
- **US-13:** Export and restore planner data through the existing backup flow.
- **US-14:** Use the module offline without changing actual Asset Ledger records.

---

## 5. Functional Requirements

## FR-01 — Plan Management

Users can:

- Create, edit, duplicate, archive, and delete plans.
- Set plan name and optional description.
- Select base currency. MVP supports the existing VND-only asset model.
- Select or refresh a baseline explicitly.
- Set one active scenario per plan.
- View plan creation and last-update dates.

Rules:

- Plan creation captures a detailed baseline from current active assets and liabilities.
- Baseline refresh is an explicit user action.
- Refreshing a baseline must not silently change saved scenario assumptions or allocations.
- Deleting a plan deletes only planner records belonging to that plan.
- Deleting a plan must not delete actual assets, liabilities, activities, snapshots, quotes, or trade fills.

## FR-02 — Baseline Snapshot

Create a planner-specific baseline snapshot from current Asset Ledger data.

Each baseline must capture:

- Snapshot ID.
- Plan ID.
- Capture timestamp.
- Source asset records (immutable copies of relevant fields).
- Source liability records (immutable copies of relevant fields).
- Per-holding investability and liquidity policy.
- Total asset value.
- Total liabilities.
- Total NAV / net worth.
- Investable asset value.
- Liquid asset value.

For each asset, capture at least:

- `assetId`
- `name`
- `group`
- `value`
- `archived`
- `symbol` when present
- `sector` when present
- `investable`
- `liquidity`

For each liability, capture at least:

- `liabilityId`
- `name`
- `term`
- `amount`

Only active assets should be included in the baseline. Preserve original asset IDs as references, but store values and names as immutable copies so that later changes to Asset Ledger do not rewrite historical plan baselines.

Do not use the existing group-only `Snapshot` as the sole source for planner holdings.

## FR-03 — Investment Objective

Fields:

| Field | Type | Required | Rule |
|---|---|---:|---|
| Current NAV | Integer VND | Yes | Derived from baseline |
| Target NAV | Integer VND | Yes | Greater than zero |
| Target date | Date | Yes | After baseline date |
| Target type | Enum | Yes | `nominal` or `real` |
| Inflation rate | Decimal | Conditional | Non-negative |
| Monthly contribution | Integer VND | No | Default zero; non-negative |
| Contribution growth rate | Decimal | No | Default zero |
| Contribution timing | Enum | Yes | `beginning_of_month` or `end_of_month` |

Rules:

- Target NAV refers to total net worth, not investable assets.
- If target type is `real`, convert the target into nominal target NAV at the target date:

  `Nominal Target NAV = Real Target NAV × (1 + Inflation Rate) ^ Years`

- Show nominal and real values clearly.
- Contributions represent new external capital entering the user's total wealth.
- Internal transfers between cash, savings, stocks, gold, and other holdings must not be counted as contributions.
- Do not assume that monthly contribution is automatically available for investment if it is not external capital.

## FR-04 — Risk Profile

Fields:

| Field | Type | Default |
|---|---|---:|
| Profile | `conservative / moderate / aggressive` | `moderate` |
| Target annual volatility | Decimal | 0.15 |
| Maximum drawdown tolerance | Decimal | 0.20 |
| Minimum liquid allocation | Decimal | 0.10 |
| Maximum illiquid allocation | Decimal or null | null |
| Capital preservation priority | `low / medium / high` | `medium` |

Rules:

- Presets may prefill values, but explicit numeric constraints take precedence.
- Volatility and maximum drawdown are different measures.
- MVP must not claim that a volatility limit guarantees a maximum drawdown.
- If the selected risk limits cannot be assessed with available assumptions, show the metric as unavailable rather than inventing a value.

## FR-05 — Asset-Class Assumptions

Use the existing six `AssetGroup` values. Do not introduce unsupported asset groups in this module.

For each enabled group, configure:

- Expected annual return.
- Annual volatility.
- Minimum target weight.
- Maximum target weight.
- Default liquidity classification.
- Enabled/disabled for allocation.

For each holding, configure investability and liquidity in the plan baseline.

All return and volatility assumptions must be user-editable and visibly labeled as assumptions.

MVP must not silently populate market forecasts or correlations. A blank assumption must remain blank until the user enters or explicitly accepts a clearly labeled illustrative preset.

## FR-06 — Manual Allocation

Users can:

- Set target weights for each enabled, investable asset group.
- View total target weight in real time.
- View current investable weights.
- View target allocation values based on Investable Asset Value.
- See allocation validation errors.
- Save the allocation as a scenario.
- Edit the allocation later.

Rules:

- Target weights are decimal fractions internally and displayed as percentages.
- Weights must sum to 100% within a defined rounding tolerance.
- Minimum and maximum constraints must be validated.
- Non-investable assets must not receive target weights.
- Do not silently normalize weights.
- A manual allocation may be saved even when its projected outcome misses the goal, but the gap must be visible.

## FR-07 — Automatic Allocation

The automatic allocator shall pursue the goal subject to configured constraints.

MVP optimization approach:

`Minimize portfolio variance`

Subject to:

- Sum of investable asset weights equals 1.
- Per-group minimum and maximum weights are respected.
- Expected return meets the required investable-portfolio return, where feasible.
- Minimum liquidity and maximum illiquid constraints are respected.
- Only enabled asset groups with valid assumptions are included.

Use a covariance matrix derived from user-provided annual volatility and explicitly configured pairwise correlations.

Do not silently assume zero correlation or any other correlation value. If correlations are missing, either:
- request them before running risk-constrained optimization; or
- offer a clearly labeled illustrative correlation preset that the user explicitly accepts.

The optimizer must:

- Return weights, solver status, and constraint validation.
- Report infeasibility honestly.
- Never silently relax constraints.
- Never present an infeasible result as optimal.
- Allow the user to copy the generated allocation into Manual mode and edit it.
- Store a snapshot of the assumptions used for the optimization.

If infeasible, show possible user-controlled changes:
- Increase horizon.
- Increase external contributions.
- Reduce target NAV.
- Adjust allocation constraints.
- Review expected-return assumptions.

Do not automatically change the user's target or risk settings.

## FR-08 — Required Return and Goal Feasibility

The target is total net worth, while portfolio allocation applies only to investable assets.

At baseline:

`Non-investable Net Position = Non-investable Asset Value - Baseline Liabilities`

For a simplified MVP projection:

`Projected Total NAV = Projected Investable Portfolio Value + Non-investable Net Position`

This assumes non-investable assets and liabilities remain unchanged during the projection period. Display this assumption.

The required return calculation must solve for the return on the investable portfolio that reaches the target net worth after accounting for external contributions and the fixed non-investable net position.

If the required investable portfolio value at the target date is zero or negative, handle the case explicitly. Do not pass invalid values into CAGR formulas.

Without contributions, when the required investable ending value and starting investable value are both positive:

`Required CAGR = (Required Investable Ending Value / Starting Investable Value) ^ (1 / Years) - 1`

With recurring contributions, solve for the periodic return numerically using the configured contribution timing. Do not use a simplified CAGR formula that ignores contributions.

If there are no investable assets and no contributions, show that a return-based allocation cannot be calculated.

## FR-09 — Bull / Base / Bear Projection

Each scenario supports three market paths:

- Bull.
- Base.
- Bear.

Each market path contains an annual return assumption for every allocated asset group.

MVP projection:

- Use deterministic monthly compounding.
- Convert effective annual return to monthly return consistently:

  `Monthly Return = (1 + Annual Return) ^ (1 / 12) - 1`

- Apply contributions at the configured beginning or end of month.
- Assume the target allocation is maintained through periodic rebalancing for projection purposes; label the rebalancing assumption.
- Calculate projected investable portfolio value.
- Add the fixed non-investable net position to calculate projected total NAV.

Display:

- Projected NAV path.
- Target NAV line.
- Target date.
- Projected total NAV at target date.
- Total external contributions.
- Investment gain.
- Gap to target.
- Goal status: `achieved`, `not_achieved`, or `incomplete`.

A deterministic constant-return projection is an illustration, not a forecast or guarantee.

## FR-10 — Risk Analysis

MVP supports:

- Expected portfolio return.
- Portfolio volatility only when a valid covariance matrix exists.
- Asset-group concentration.
- Investable and liquid allocation ratios.
- User-configured multi-asset stress tests.

Concentration metrics:

- Largest asset-group weight.
- HHI: `Σ(weight[i] ^ 2)`.
- Count of asset groups with non-zero target weight.

Volatility:

`Portfolio Volatility = sqrt(wᵀ × Covariance Matrix × w)`

`Covariance[i][j] = Volatility[i] × Volatility[j] × Correlation[i][j]`

Validate that the correlation/covariance matrix is symmetric and positive semi-definite within numerical tolerance.

Do not infer correlations from the existing Portfolio Risk page. It has no correlation model.

### Stress testing

Allow the user to configure shocks by existing asset group, for example:

- Stocks: -10%, -20%, -30%.
- Gold: -10%.
- Real estate: -15%.
- Savings: 0%.

Calculate the change in total NAV using the baseline holding values and configured shocks. Non-investable assets may be included in stress tests if the user configures a shock for their group.

Stress tests are hypothetical scenarios, not forecasts.

## FR-11 — Rebalancing and Action Plan

Compare the selected baseline's investable holdings with the target allocation.

Display by asset group:

- Current investable value.
- Current investable weight.
- Target value.
- Target weight.
- Difference.
- Suggested action: buy, sell, or hold.

Support:

- Immediate rebalancing.
- Gradual rebalancing.
- Contribution-based rebalancing.

Rules:

- Action plan uses investable assets only.
- Non-investable holdings must not produce buy/sell instructions.
- Do not execute trades.
- Do not create Asset Ledger activities or stock trade fills.
- Internal transfers are not external contributions.
- If transaction fees/taxes are not configured, do not invent them.
- The plan is an estimate and should explain that actual execution prices and costs may differ.

MVP action plan should be at asset-group level, not individual ticker/security level. Individual stock selection and trade sizing are out of scope.

## FR-12 — Scenario Management

Users can:

- Create multiple scenarios within a plan.
- Duplicate, rename, edit, and delete scenarios.
- Select an active scenario.
- Compare at least two scenarios.
- Preserve the assumptions and baseline reference used at calculation time.

Compare:

- Allocation weights.
- Expected return.
- Portfolio volatility, if available.
- Projected total NAV at target date.
- Goal gap.
- Liquid allocation.
- Stress-test impact.
- Optimization status.

## FR-13 — Existing Portfolio Risk Tool Integration

- Keep `/tools/portfolio-risk` and its current stock exposure behavior.
- Add a separate `/tools/portfolio-planner` route.
- Add a Portfolio Planner card to the Tools page.
- The planner may link to the existing concentration tool for ticker/sector detail.
- Do not duplicate ticker/sector calculations in the planner MVP unless a specific workflow requires it.

## FR-14 — Backup, Restore, and Data Lifecycle

Extend the existing `BackupData` and versioned backup envelope.

Requirements:

- Add arrays for planner plans, planner baseline snapshots, and planner scenarios.
- Increment `BACKUP_VERSION` from 3 to 4.
- Keep accepting versions 1, 2, and 3.
- For old backups with no planner data, restore empty planner tables.
- Include planner tables in `collectBackupData()`.
- Include planner tables in `replaceAllData()` transaction.
- Include planner tables in `deleteAllData()`.
- Include planner counts in `dataCounts()` and the database-empty decision.
- Validate planner data during backup import.
- Preserve encrypted backup compatibility.
- Ensure restore is atomic across all user-data tables.
- Create the existing safety backup before destructive restore, following current behavior.

Do not store planner state in `localStorage`. Use Dexie, consistent with the main application records.

---

## 6. Repository-Aligned Data Model

Prefer a small number of planner tables with typed records. Avoid over-normalizing the MVP into many tiny stores.

Recommended new Dexie tables:

1. `portfolioPlans`
2. `portfolioBaselines`
3. `portfolioScenarios`

Suggested Dexie schema version: 4.

Suggested indexes:

```ts
portfolioPlans: 'id, status, updatedAt'
portfolioBaselines: 'id, planId, capturedAt'
portfolioScenarios: 'id, planId, updatedAt'
```

Confirm Dexie index syntax and migration behavior against the existing code before implementation.

### 6.1 PortfolioPlan

```ts
interface PortfolioPlan {
  id: string
  name: string
  description?: string
  status: 'active' | 'archived'
  baseCurrency: 'VND'
  objective: PlanningObjective
  riskProfile: PlanningRiskProfile
  baselineId: string
  activeScenarioId?: string
  createdAt: string
  updatedAt: string
}
```

### 6.2 PlanningObjective

```ts
interface PlanningObjective {
  targetNav: number
  targetDate: string
  targetType: 'nominal' | 'real'
  inflationRate: number
  monthlyContribution: number
  contributionGrowthRate: number
  contributionTiming: 'beginning_of_month' | 'end_of_month'
}
```

Do not persist a separate editable `currentNav` when it can be derived from the immutable baseline. Store derived calculation outputs in scenario results.

### 6.3 PlanningRiskProfile

```ts
interface PlanningRiskProfile {
  profile: 'conservative' | 'moderate' | 'aggressive'
  targetAnnualVolatility: number
  maximumDrawdownTolerance: number
  minimumLiquidAllocation: number
  maximumIlliquidAllocation?: number
  capitalPreservation: 'low' | 'medium' | 'high'
}
```

### 6.4 PortfolioBaseline

```ts
interface PortfolioBaseline {
  id: string
  planId: string
  capturedAt: string
  source: 'live_assets'
  assets: PlanningBaselineAsset[]
  liabilities: PlanningBaselineLiability[]
  totals: {
    totalAssets: number
    totalLiabilities: number
    totalNav: number
    investableAssetValue: number
    nonInvestableAssetValue: number
    liquidAssetValue: number
  }
}
```

### 6.5 PlanningBaselineAsset

```ts
interface PlanningBaselineAsset {
  assetId: string
  name: string
  group: AssetGroup
  value: number
  symbol?: string
  sector?: string
  investable: boolean
  liquidity: 'high' | 'medium' | 'low'
  exclusionNote?: string
}
```

Use the existing `AssetGroup` type from `src/domain/types.ts`. Do not redefine a second incompatible asset-group union.

### 6.6 PlanningBaselineLiability

```ts
interface PlanningBaselineLiability {
  liabilityId: string
  name: string
  term: LiabilityTerm
  amount: number
}
```

Use the existing `LiabilityTerm` type.

### 6.7 AssetGroupAssumption

```ts
interface AssetGroupAssumption {
  group: AssetGroup
  enabled: boolean
  expectedAnnualReturn: number | null
  annualVolatility: number | null
  minimumWeight: number
  maximumWeight: number
  liquidity: 'high' | 'medium' | 'low'
}
```

A null return or volatility means the user has not supplied the assumption. Do not replace null with an invented value.

### 6.8 CorrelationAssumption

```ts
interface CorrelationAssumption {
  groupA: AssetGroup
  groupB: AssetGroup
  correlation: number
}
```

Store one canonical pair per two distinct groups. Diagonal correlation is implicitly 1. Validate pair uniqueness and matrix validity before risk calculations.

### 6.9 PortfolioScenario

```ts
interface PortfolioScenario {
  id: string
  planId: string
  name: string
  mode: 'manual' | 'automatic'
  status: 'draft' | 'calculated' | 'infeasible' | 'error'
  baselineId: string
  assumptions: {
    assetGroups: AssetGroupAssumption[]
    correlations: CorrelationAssumption[]
    marketReturns: {
      bull: Partial<Record<AssetGroup, number>>
      base: Partial<Record<AssetGroup, number>>
      bear: Partial<Record<AssetGroup, number>>
    }
  }
  allocation: Partial<Record<AssetGroup, number>>
  optimization?: {
    status: 'not_run' | 'feasible' | 'infeasible' | 'error'
    objective: 'minimum_variance'
    message?: string
    iterations?: number
  }
  result?: PortfolioScenarioResult
  createdAt: string
  updatedAt: string
}
```

Scenario assumptions must be copied into the scenario. Editing a plan's default assumptions must not silently rewrite an existing scenario.

### 6.10 PortfolioScenarioResult

```ts
interface PortfolioScenarioResult {
  calculationVersion: number
  calculatedAt: string
  requiredAnnualReturn: number | null
  expectedAnnualReturn: number | null
  annualVolatility: number | null
  projectedNavAtTargetDate: {
    bull: number
    base: number
    bear: number
  }
  goalGapAtTargetDate: {
    bull: number
    base: number
    bear: number
  }
  totalExternalContributions: number
  goalStatus: {
    bull: 'achieved' | 'not_achieved' | 'incomplete'
    base: 'achieved' | 'not_achieved' | 'incomplete'
    bear: 'achieved' | 'not_achieved' | 'incomplete'
  }
}
```

### 6.11 Projection points

Projection points may be embedded in scenario results or stored separately if the implementation demonstrates a performance or storage benefit. Keep the MVP simple.

```ts
interface PortfolioProjectionPoint {
  period: string
  marketScenario: 'bull' | 'base' | 'bear'
  investablePortfolioValue: number
  totalNav: number
  cumulativeExternalContributions: number
}
```

### 6.12 Action plan output

Action plan values can be calculated from baseline and scenario allocation. Persist only if needed for user annotations or historical audit; otherwise derive them.

```ts
interface PortfolioAction {
  group: AssetGroup
  currentInvestableValue: number
  currentWeight: number
  targetValue: number
  targetWeight: number
  adjustmentValue: number
  action: 'buy' | 'sell' | 'hold'
}
```

---

## 7. Calculation Engine Requirements

Keep calculations in pure domain functions under the existing `src/domain/` convention. Do not put financial formulas directly in React components.

Suggested files:

```text
src/domain/
  portfolioPlanning.ts
  portfolioAllocation.ts
  portfolioSimulation.ts
  portfolioPlanningRisk.ts
  portfolioRebalancing.ts
```

These are suggestions, not mandatory filenames. Reuse existing modules when appropriate.

### 7.1 Existing functions to reuse

- `balanceSheetOf()` from `src/domain/netWorth.ts` for assets, liabilities, and net worth.
- `totalsOf()` from `src/domain/netWorth.ts` for active asset totals by group.
- `ASSET_GROUPS`, `GROUP_META`, `Asset`, `AssetGroup`, `Liability`, and `LiabilityTerm` from `src/domain/types.ts`.
- Existing money/percentage formatting from `src/domain/money.ts`.
- Existing chart components and CSS patterns where appropriate.
- Existing backup validation and envelope functions.

Do not copy and maintain duplicate implementations of these existing calculations.

### 7.2 Currency and numeric conventions

- All current Asset Ledger monetary values are whole VND numbers.
- Keep stored currency values as integer VND.
- Keep rates, correlations, and allocation weights as decimal fractions.
- Do not round intermediate calculations unnecessarily.
- Round monetary values only at defined persistence/display boundaries.
- Reject NaN and infinite values.
- Keep units explicit in names and types.

### 7.3 Required return without contributions

Let:

- `N0` = baseline total NAV.
- `I0` = baseline investable asset value.
- `F` = non-investable asset value minus baseline liabilities.
- `T` = nominal target NAV at target date.
- `Y` = years to target.

Required investable ending value:

`I_target = T - F`

When `I0 > 0` and `I_target > 0`:

`Required CAGR = (I_target / I0) ^ (1 / Y) - 1`

Handle zero or negative `I_target`, zero `I0`, and invalid horizons explicitly.

### 7.4 Required return with contributions

Solve for the monthly return that makes the projected investable portfolio equal `I_target`, accounting for:

- Contribution amount.
- Contribution growth rate.
- Contribution timing.
- Number of months.

Use a robust numerical solver such as bisection with a bounded search interval and explicit convergence status.

Do not use a formula that subtracts total contributions from target and then applies CAGR unless it is explicitly labeled as an approximation.

### 7.5 Portfolio expected return

`Expected Portfolio Return = Σ(weight[i] × expectedReturn[i])`

This is an arithmetic weighted expected return under the configured assumptions.

### 7.6 Portfolio volatility

`Portfolio Volatility = sqrt(wᵀ × Covariance Matrix × w)`

`Covariance[i][j] = Volatility[i] × Volatility[j] × Correlation[i][j]`

Do not calculate portfolio volatility without a valid, explicit correlation matrix or a user-accepted illustrative preset.

### 7.7 Deterministic projection

For a constant effective annual portfolio return:

`Monthly Return = (1 + Annual Return) ^ (1 / 12) - 1`

For end-of-month contributions:

`InvestableNAV(n) = InvestableNAV(0) × (1 + r)^n + C × (((1 + r)^n - 1) / r)`

When `r = 0`:

`InvestableNAV(n) = InvestableNAV(0) + n × C`

For beginning-of-month contributions, add each contribution before applying that month's return.

For group-specific annual returns, calculate each group's monthly growth and aggregate values under the stated periodic rebalancing assumption. Document the calculation method and test it.

Then:

`Total NAV(n) = Investable Portfolio Value(n) + Non-investable Asset Value(0) - Liabilities(0)`

This assumes non-investable assets and liabilities remain constant.

### 7.8 Stress tests

For each holding group:

`Stressed Value = Baseline Value × (1 + Shock)`

Calculate stressed total NAV by including:
- Shocks to configured asset groups.
- Unchanged groups where shock is zero or absent.
- Liabilities unchanged in MVP.

Do not call this a probabilistic loss estimate.

### 7.9 Rebalancing

Target value per group:

`Target Value[i] = Investable Asset Value × Target Weight[i]`

Adjustment:

`Adjustment[i] = Target Value[i] - Current Investable Value[i]`

Positive means buy/add exposure; negative means sell/reduce exposure.

For contribution-based rebalancing, allocate new contributions toward underweight groups before proposing sales. Do not create ledger transactions.

### 7.10 Drawdown and probability

MVP must not fabricate maximum drawdown or probability of reaching the goal.

- Deterministic constant-return projections do not provide meaningful maximum drawdown.
- A target volatility input does not imply a maximum drawdown guarantee.
- Probability of goal achievement requires a stochastic model such as Monte Carlo and is out of MVP scope.
- Display these as unavailable / future capability until implemented.

---

## 8. UI / UX Requirements

Follow existing Asset Ledger styles and mobile layout rules.

### Screen 1 — Tools landing page

Add a Portfolio Planner tool card alongside the existing tools.

### Screen 2 — Plan list / dashboard

Display:
- Plan name.
- Baseline date.
- Current total NAV.
- Target NAV.
- Target date.
- Required return, when calculable.
- Active scenario.
- Plan status.

Allow create, open, duplicate, archive, and delete.

### Screen 3 — Plan setup

Sections:
1. Objective.
2. Contribution settings.
3. Baseline asset classification.
4. Risk profile.
5. Asset-group assumptions.
6. Allocation constraints.

Use progressive disclosure for advanced settings.

### Screen 4 — Portfolio builder

- Manual / Automatic selector.
- Allocation inputs by existing asset group.
- Current and target allocation comparison.
- Expected return.
- Portfolio volatility if valid.
- Constraint validation.
- Save scenario.

### Screen 5 — Simulation and risk

- Bull/Base/Bear NAV projection.
- Target NAV line.
- Projected NAV at target date.
- Goal gap.
- Assumptions and limitations.
- Concentration metrics.
- Stress test controls.

### Screen 6 — Action plan

- Current investable allocation.
- Target allocation.
- Buy / sell / hold amount by asset group.
- Immediate / gradual / contribution-based mode.
- Clear notice that actions are informational and do not execute trades.

### UX requirements

- Use existing `PageHeader`, `Card`, `Field`, `Money`, toast, dialog, and chart patterns.
- Use existing locale-aware formatting.
- Add English and Vietnamese translations.
- Preserve dark/light theme behavior.
- Support desktop and mobile layouts.
- Include loading, empty, validation, infeasible, and error states.
- No inert buttons or decorative controls presented as functional.
- Keep advanced risk inputs out of the initial simple setup flow.

---

## 9. Persistence and Migration

### 9.1 Dexie migration

- Increment `AssetLedgerDB` from schema version 3 to version 4.
- Add `portfolioPlans`, `portfolioBaselines`, and `portfolioScenarios`.
- Do not rename or recreate existing tables.
- No migration of existing assets is required because planner data is new.
- Ensure a version-3 database opens without data loss.
- Add tests using the existing `fake-indexeddb` test dependency.

### 9.2 Database helpers

Update relevant helpers in `src/db/db.ts`:

- `dataCounts()`
- `isDatabaseEmpty()`
- `collectBackupData()`
- `replaceAllData()`
- `deleteAllData()`

Use Dexie transactions so planner records are restored or cleared consistently with the rest of the user data.

### 9.3 Backup version

- Increment `BACKUP_VERSION` from 3 to 4.
- Extend `BackupData` with planner arrays.
- Validate planner records in `validateBackupData()`.
- Accept versions 1, 2, and 3 as currently supported, plus version 4.
- Missing planner arrays in old backups become empty arrays.
- Ensure encrypted and unencrypted backups both include planner records.
- Ensure the restore safety-copy flow remains intact.

### 9.4 App lock behavior

Planner data is local IndexedDB data and follows the existing app startup/unlock gate. Do not add a separate planner password or encryption implementation.

---

## 10. Testing Requirements

### 10.1 Domain unit tests

Test at least:

- Active versus archived asset handling.
- Total assets, liabilities, and net worth.
- Investable versus non-investable totals.
- Baseline snapshot immutability.
- Required CAGR without contributions.
- Required return with end-of-month contributions.
- Required return with beginning-of-month contributions.
- Zero-return projection.
- Inflation-adjusted target.
- Negative/zero investable ending target edge cases.
- Portfolio expected return.
- Valid covariance matrix calculation.
- Missing correlation handling.
- Invalid correlation range.
- Non-positive-semidefinite matrix rejection.
- Allocation sum validation.
- Min/max allocation constraints.
- Liquidity constraints.
- HHI concentration.
- Multi-group stress test.
- Rebalancing calculations.
- Contribution-based rebalancing.
- Scenario duplication with independent IDs.

### 10.2 Persistence and backup tests

Test:

- Dexie v3 to v4 upgrade.
- Existing v3 user data remains intact.
- Planner records persist after reload.
- Planner records are included in backup export.
- Version-3 backup restores with empty planner tables.
- Version-4 backup restores planner records.
- Invalid planner records are rejected.
- Delete-all clears planner records.
- Database-empty checks include planner records.
- Restore is atomic across existing and new tables.

### 10.3 UI / E2E tests

Add Playwright coverage for:

- Open Portfolio Planner from Tools.
- Create a plan.
- Capture and classify a baseline.
- Configure objective and contributions.
- Save a manual scenario.
- View Bull/Base/Bear projection.
- Create or run an automatic scenario when feasible.
- Display infeasibility clearly.
- View action plan.
- Reload and verify saved data.
- Verify actual Asset Ledger holdings are unchanged.

---

## 11. Acceptance Criteria

MVP is complete when:

1. Portfolio Planner is available from the existing Tools page.
2. It uses the existing React, TypeScript, router, CSS, i18n, and Dexie architecture.
3. It uses the existing six `AssetGroup` values without silently extending the core model.
4. It captures active assets and liabilities as a detailed immutable planner baseline.
5. It distinguishes Total NAV, Investable Asset Value, and Liquid Asset Value.
6. It supports target NAV, target date, inflation, and external contributions.
7. It supports manual allocation.
8. It validates allocation and risk constraints.
9. It calculates required return using the correct investable-portfolio base.
10. It supports Bull/Base/Bear deterministic projections.
11. It supports automatic allocation when a valid covariance model and feasible constraints exist.
12. It reports missing assumptions and infeasibility honestly.
13. It provides group-level stress testing and concentration analysis.
14. It generates a group-level, non-executable action plan.
15. It supports multiple plans and scenarios.
16. It stores planner records in the existing `asset-ledger` Dexie database.
17. It extends the existing backup/restore mechanism compatibly.
18. It supports offline use and both existing locales.
19. Existing Asset Ledger functionality and data remain intact.
20. All relevant unit, integration, build, and E2E checks pass.

---

## 12. Implementation Roadmap

### Phase 0 — Verify Repository

Before coding:

- Inspect the current live repository and compare it with the findings in this document.
- Read `AGENTS.md` and follow repository-specific instructions.
- Inspect `src/domain/types.ts`, `src/domain/netWorth.ts`, `src/domain/portfolioRisk.ts`.
- Inspect `src/db/db.ts`, backup validation, backup collection, restore, and delete-all flows.
- Inspect `src/App.tsx`, `src/pages/Tools.tsx`, `src/components/Layout.tsx`.
- Inspect `src/i18n/` and `src/styles.css`.
- Inspect tests and current package scripts.
- Identify the correct existing conventions for IDs, timestamps, error handling, and Dexie testing.

**Deliverable:** A concise implementation plan listing the exact files to change, new files, database/backup changes, and test plan. Do not begin broad implementation before this inspection.

### Phase 1 — Planning Foundation

Implement:
- Planner TypeScript models.
- Dexie v4 tables.
- Baseline capture from active assets and liabilities.
- Plan CRUD.
- Objective and risk settings.
- Holding-level investability classification.
- Backup v4 compatibility.
- Tools card and route.
- English/Vietnamese strings.

### Phase 2 — Manual Allocation and Simulation

Implement:
- Asset-group assumptions.
- Manual allocation editor.
- Allocation validation.
- Required return calculations.
- Bull/Base/Bear deterministic projection.
- Scenario persistence and comparison.
- Charts and summary UI.

### Phase 3 — Automatic Allocation and Action Plan

Implement:
- Correlation editor and matrix validation.
- Automatic allocation solver.
- Feasibility reporting.
- Portfolio volatility.
- Concentration analysis.
- Multi-group stress tests.
- Group-level rebalancing/action plan.

### Phase 4 — Future Enhancements

Out of current implementation scope:
- Monte Carlo simulation.
- Probability of goal achievement.
- Path-based maximum drawdown.
- Historical backtesting.
- Risk contribution.
- Security-level allocation across individual stocks.
- Tax-aware rebalancing.
- Multi-currency assets.
- Liability repayment planning.
- Real-estate valuation scenarios.

Do not implement Phase 4 unless explicitly requested.

---

## 13. Suggested File Placement

Adapt to the current repository conventions. Suggested additions:

```text
src/
├── domain/
│   ├── portfolioPlanning.ts
│   ├── portfolioAllocation.ts
│   ├── portfolioSimulation.ts
│   ├── portfolioPlanningRisk.ts
│   └── portfolioRebalancing.ts
├── pages/
│   └── PortfolioPlanner.tsx
└── components/
    └── portfolio-planner/
        ├── PlanList.tsx
        ├── PlanSetup.tsx
        ├── BaselineEditor.tsx
        ├── PortfolioBuilder.tsx
        ├── SimulationDashboard.tsx
        ├── ScenarioComparison.tsx
        └── ActionPlan.tsx
```

Update existing files where required:

- `src/domain/types.ts`
- `src/db/db.ts`
- `src/domain/backup.ts`
- Backup service / restore orchestration
- `src/App.tsx`
- `src/pages/Tools.tsx`
- `src/i18n/vi.ts` and the English translation source
- `src/styles.css`
- Relevant tests

Do not create files that duplicate existing helpers or components.

---

## 14. Coding-Agent Instructions

Read the repository before implementation. This specification is the product requirement, but the repository is the source of truth for existing code conventions and data semantics.

Required workflow:

1. Inspect the repository and `AGENTS.md`.
2. Verify the architecture findings in Section 2 against the current code.
3. Identify exact files and existing functions to reuse.
4. Present a concise implementation plan before broad changes.
5. Implement one phase at a time.
6. Keep financial calculations in pure domain functions.
7. Keep React components focused on presentation and user interaction.
8. Add tests for all financial formulas and data migrations.
9. Run `npm run typecheck`, `npm test`, `npm run build`, and relevant `npm run e2e` checks.
10. Fix regressions before reporting completion.

Engineering constraints:

- Do not create another database.
- Do not introduce a backend.
- Do not duplicate the actual Asset, Liability, or NAV source of truth.
- Do not modify existing asset records just to store planner-specific investability.
- Do not alter the behavior of the existing Portfolio Risk tool.
- Do not add unsupported asset groups without a separate explicit decision.
- Do not invent expected returns, volatilities, or correlations.
- Do not claim deterministic projections are forecasts.
- Do not claim volatility limits guarantee maximum drawdown.
- Do not execute transactions or modify actual holdings.
- Do not break old backup imports.
- Do not rewrite unrelated modules.
- Do not add dependencies without checking license, maintenance, bundle size, and compatibility.

Final implementation report must include:

- Summary of implemented features.
- Architecture decisions and files changed.
- Dexie schema and backup version changes.
- Calculation methods and assumptions.
- Tests and build results.
- Known limitations.
- Any requirements not implemented and why.

---

## 15. MVP Definition of Done

A user can:

1. Open Portfolio Planner from Tools.
2. Create a plan using a snapshot of current Asset Ledger assets and liabilities.
3. Classify individual holdings as investable or non-investable.
4. Set a target net worth and target date.
5. Configure external contributions and inflation assumptions.
6. Set risk limits and asset-group assumptions.
7. Create and save a manual target allocation.
8. Calculate required return against the correct investable portfolio base.
9. View Bull, Base, and Bear NAV projections.
10. Compare multiple scenarios.
11. Generate an automatic allocation when the inputs and constraints make it feasible.
12. See why an allocation is infeasible when it cannot be generated.
13. Review group-level risk/stress results.
14. View a non-executable action plan.
15. Export and restore planner data through the existing backup workflow.
16. Continue using the app offline.
17. Verify that actual Asset Ledger holdings and transactions were not changed by planning.

**End of specification.**
