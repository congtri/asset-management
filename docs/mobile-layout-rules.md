# Mobile/PWA layout rules

These rules are normative for every mobile and PWA implementation in Asset Ledger. A change
that adds a new page, dialog, card, form, table, or navigation item must follow these rules.
Desktop behavior may remain different, but mobile behavior must not be inferred from desktop
CSS alone.

## Reference captures

The current mobile reference set is captured at **390 x 844** and stored in
[`mobile-ui-reference`](./mobile-ui-reference/):

- [Welcome](./mobile-ui-reference/welcome.png)
- [Unlock](./mobile-ui-reference/unlock.png)
- [Overview](./mobile-ui-reference/overview.png)
- [Assets](./mobile-ui-reference/assets.png)
- [Activity](./mobile-ui-reference/activity.png)
- [Reports](./mobile-ui-reference/reports.png)
- [Tools](./mobile-ui-reference/tools.png)
- [Pre-Earnings](./mobile-ui-reference/pre-earnings.png)
- [Trade Journal](./mobile-ui-reference/trade-journal.png)
- [Portfolio Risk](./mobile-ui-reference/portfolio-risk.png)
- [Gold Prices](./mobile-ui-reference/gold-prices.png)
- [Settings](./mobile-ui-reference/settings.png)

The reference set is a baseline, not permission to reproduce defects. If a rule and a
screenshot disagree, the rule wins.

## 1. Breakpoints and viewport

1. Mobile/PWA layout applies at `max-width: 900px`.
2. Validate at 320, 390, 430, 768, and 900 px wide. The primary visual baseline is 390 x 844.
3. Use `width=device-width` and `viewport-fit=cover`.
4. The page must never create horizontal page overflow. A table or chart may scroll inside its own
   container, but the document body must remain within the viewport.
5. At 320 px, preserve at least 16 px horizontal page padding. Form controls use the shared
   38 px control height; navigation and header icon targets keep 44 px.
6. Do not use viewport-width values that can overflow the container. Prefer `min(100%, ...)`,
   `minmax(0, ...)`, `width: 100%`, and `overflow-x: auto`.

## 2. Shell and navigation

1. At <= 900 px, hide the desktop sidebar.
2. Use a fixed mobile header pinned at the top of the page; it must not scroll or shift:
   - 16 px horizontal padding and 12 px vertical padding.
   - brand on the left;
   - security status and Settings action on the right;
   - no page title in the header.
3. Keep the primary mobile tab bar fixed at the bottom:
   - five tabs only: Overview, Assets, Activity, Reports, Tools;
   - Settings remains in the mobile header;
   - active tab is clear through icon, label, and selected surface;
   - tab labels remain visible; do not replace labels with icons only.
4. The tab bar is a floating pill surface, not a full-width rectangle:
   - 12 px from each viewport edge;
   - 5 px internal padding;
   - translucent surface with backdrop blur;
   - rounded ends and restrained border/shadow.
5. Keep all fixed navigation above page content. Use `z-index` consistently:
   - mobile header: 30;
   - tab bar: 40;
   - dialog/backdrop: above the shell.
6. Main content uses:
   - 18 px top padding;
   - 16 px horizontal padding;
   - bottom padding `calc(92px + env(safe-area-inset-bottom))`.
7. The tab bar bottom offset must include `env(safe-area-inset-bottom)`. Standalone PWA
   adjustments are allowed only for the installed-app chrome differences.

## 3. Page structure

1. A page has one primary `h1` and one short supporting subtitle.
2. Use this order:
   - page header;
   - primary actions;
   - summary/hero content;
   - supporting cards;
   - secondary details.
3. On mobile, the page header and actions are vertical:
   - title and subtitle first;
   - actions below, full width;
   - do not place long action groups beside the title.
4. Use a 10 px gap between top-level page sections.
5. Keep page content within the 16 px side gutter. Do not make cards edge-to-edge unless the
   component is intentionally a full-bleed PWA surface.
6. A page may scroll vertically indefinitely. Do not compress or hide important content to fit
   one viewport.

## 4. Page actions

1. One primary action per page/section. It uses the accent fill and is visually dominant.
2. On mobile, primary and secondary actions are full width and stack vertically.
3. For a group of two or more actions:
   - preserve action hierarchy;
   - place the primary action first;
   - use the same width and spacing;
   - do not allow labels to wrap or become clipped.
4. Use icon + text for primary actions. Icon-only actions are allowed only where the accessible
   name is explicit and the action is secondary.
5. Form controls (buttons, inputs, selects and segmented options) use the shared 38 px height on
   mobile. Navigation and header icon controls keep a 44 x 44 px hit area; a visually smaller
   icon control may exist only when it has an invisible hit area that reaches 44 x 44 px.
6. Keep destructive actions visually separate and use the danger style. Never make a destructive
   action the primary accent action.
7. Any button intended to be circular must have equal width and height, `aspect-ratio: 1`, and
   `border-radius: 50%`. Do not use a fixed width/height pair that can be overridden by a
   component or responsive rule. The overview privacy toggle is 30% smaller than the standard
   control: 29 x 29 px on desktop and 27 x 27 px on mobile. Other icon-only circular controls
   must keep a 44 x 44 px hit area.

## 5. Cards and grids

1. Use the shared surface token, 1 px border, `--radius` (22 px), and restrained shadow.
2. Area boxes (cards and card headers) use 30% less vertical padding than the previous 20 px
   baseline: 14 px vertical with 20 px horizontal. Dense data cards may use 12 px vertical, and
   10 px is the minimum vertical padding. Do not apply this reduction to buttons, combo boxes,
   dropdowns, or text inputs; those keep their own padding and the shared 38 px control height.
3. Collapse every multi-column layout to one column at <= 900 px.
4. Two-up summary grids are allowed only for short, equal-height metrics. On 320 px, switch to
   one column if the labels or values cannot remain readable.
5. Do not use equal-width columns for a long label and a long value. Let the value/label stack.
6. Card headings are concise. Supporting text is muted and is limited to the context needed for
   the card.
7. A card must not be the only carrier of a value. Use a visible label, unit, and semantic state.

## 6. Forms and controls

1. Form fields use one column on mobile. Never keep two fields side by side if either field has a
   long label or a long numeric value.
2. The label is above the control. Keep hint/error text directly below the control.
3. Inputs and selects use the surrounding font at 14 px and the shared 38 px height with
   vertically centered text; keep 9-11 px horizontal padding. Textareas keep multi-line sizing
   with 9-11 px padding.
4. Numeric fields use tabular figures and make the unit explicit.
5. Segmented controls fill the available width and distribute options equally.
6. A segmented control with 3 options uses 3 equal columns. At 320 px, shorten labels before
   wrapping.
7. Inline validation appears in place; do not rely only on a toast.
8. For long forms:
   - split by conceptual section;
   - use one card per section;
   - keep the primary submit action at the end of the section;
   - do not hide required fields behind a collapsed section unless the collapse state is clear.

## 7. Data, tables, and charts

1. Tables remain tables. Do not convert a table to a list unless the rows have a clear
   mobile-specific card pattern.
2. Table overflow is contained inside the card with `overflow-x: auto`. The page itself must not
   scroll horizontally.
3. Preserve column headings and a minimum readable column width. Do not hide the first identifying
   column.
4. Charts are full width inside their card. Labels and selected-period values must remain readable
   without hover.
5. If a chart is too dense for 320 px:
   - simplify tick labels;
   - keep the selected value/period summary visible;
   - allow horizontal chart scrolling only as a last resort.
6. Monetary values use the shared money formatter and tabular figures. Do not format money in a
   component-specific way.

## 8. Empty states and loading

1. Empty states are centered inside a card:
   - icon/mark;
   - clear title;
   - short explanation;
   - one primary action.
2. Empty-state text must explain the next action, not only say "No data".
3. Loading states preserve the page/card shape. Do not replace the full page with a blank screen.
4. A disabled action must explain why it is unavailable when the reason is not obvious.
5. Use the existing toast for completed actions or recoverable errors. Inline validation remains
   inline.

## 9. Dialogs and overlays

1. On mobile, dialogs are bottom sheets:
   - 10 px viewport gutter;
   - aligned to the bottom;
   - 18 px radius;
   - `max-height: 92vh`;
   - internal vertical scrolling.
2. The dialog header and primary action remain visible while body content scrolls.
3. Backdrop click and Escape behavior must preserve existing confirmation semantics.
4. A destructive confirmation must state the consequence and require an explicit action.

## 10. Typography and semantic color

1. Use `Be Vietnam Pro` for text and `IBM Plex Sans` for numbers/tabular values.
2. Page title is 24-30 px, weight 600, with tight letter spacing and 1.15 line height.
3. Card title is 15-16 px, weight 600.
4. Body text is 15 px; supporting text is 12-14 px.
5. Use CSS variables for all colors. Do not hard-code colors in a component.
6. Semantic color meanings are fixed:
   - accent/green: positive, active, primary;
   - danger/red: destructive or negative;
   - gold: caution or gold-related value;
   - info: informational state;
   - muted: secondary text only.
7. Never communicate state by color alone. Pair color with text, icon, or badge.

## 11. PWA and accessibility

1. Respect `safe-area-inset-top`, `safe-area-inset-right`, `safe-area-inset-bottom`, and
   `safe-area-inset-left`.
2. Standalone PWA no-zoom behavior is allowed only in standalone mode. Normal browser pages must
   retain user zoom.
3. The app is keyboard accessible:
   - visible focus outline;
   - semantic navigation/buttons;
   - labels for all form controls;
   - accessible names for icon-only controls;
   - skip link remains available.
4. Touch targets, focus targets, and tap feedback must remain visible in both themes.
   Circular icon controls must remain visually and geometrically circular at every breakpoint.
5. Respect `prefers-reduced-motion`; animations are decorative and must never delay access to
   content.
6. Preserve Vietnamese text expansion. Avoid fixed-height text containers; allow labels
   and descriptions to wrap.

## 12. Page-specific requirements

| Page | Mobile requirement |
| --- | --- |
| Welcome | Single-column onboarding; brand at top; primary CTA full width; preview card below |
| Unlock | Centered lock card; password field and unlock action full width; recovery warning stays visible |
| Overview | Header actions stack; net-worth summary first; metric chips wrap; empty state before balance sheet |
| Assets | Refresh is secondary; Add asset is primary; Assets/Liabilities segmented control full width |
| Activity | Add activity is full width; empty state is centered; activity rows keep actions reachable |
| Reports | Snapshot/export/capture actions stack; capture current quarter is primary; empty state is one card |
| Tools | Tool entries are full-width cards with icon, title, description, and no decorative extra column |
| Pre-Earnings | Inputs and result cards are one column; tool actions stack; tables scroll inside card |
| Trade Journal | Form fields stack; save action full width; summary cards and history remain readable |
| Portfolio Risk | Metric cards use 1-2 columns only when labels fit; scenario controls and slider stack |
| Portfolio Planner | Goal fields stack; all six allocation sliders stay full width; help buttons expand inline; results and scenario rating collapse to one column; chart stays inside its card |
| Gold Prices | Unit segmented control full width; quote rows stack; refresh action remains visible |
| Settings | Settings cards stack; row labels and controls stack; segmented controls fill width |

## 13. Acceptance checklist

Before merging a mobile/PWA change, verify:

- [ ] 390 x 844 baseline and 320 px narrow layout have no document overflow.
- [ ] Header, tab bar, and content use safe-area offsets.
- [ ] Primary action is full width and visually dominant.
- [ ] Cards and forms collapse to one column.
- [ ] All form controls use the shared 38 px height; navigation controls keep 44 px touch targets
      and every control has visible focus.
- [ ] Tables/charts overflow only inside their own container.
- [ ] Empty/loading/error states preserve layout and explain the next action.
- [ ] Vietnamese labels fit without clipping.
- [ ] Light/dark themes and reduced-motion mode are checked.
- [ ] The change still works in normal browser and standalone PWA modes.
