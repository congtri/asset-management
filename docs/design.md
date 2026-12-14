# Product and interface design

## Product principles

- **Local-first:** asset records, liabilities, activities, snapshots, and settings remain in the
  user's browser storage.
- **Useful without a network:** the core ledger and cached data remain available offline; failed
  quote refreshes report an error and leave current asset prices unchanged.
- **Financial clarity:** amounts are represented in whole VND, numeric values use tabular figures,
  and the UI separates assets, liabilities, and net worth.
- **Progressive workflows:** onboarding, empty states, inline feedback, and confirmations guide
  users through setup and destructive operations.
- **Responsive by default:** the same workflows adapt from a desktop sidebar to a compact mobile
  navigation bar.

## Information architecture

The primary navigation has six sections:

| Section | Purpose |
| --- | --- |
| Overview | Current net worth, balance sheet, allocation, recent activity, and snapshot capture |
| Assets | Asset records, liabilities, and supported quote refreshes |
| Activity | Income, expenses, interest, dividends, and principal repayments |
| Reports | Dated/quarterly snapshots, net-worth bridge, trend chart, and PDF export |
| Tools | Pre-Earnings, stock trade journal, portfolio risk, portfolio planner, and gold prices |
| Settings | Preferences, local backup/restore, optional Google Drive cloud backup, encryption settings, and local data operations |

On desktop, navigation sits in a fixed sidebar. At widths up to 900px, the sidebar is hidden and
the app uses a compact sticky header plus a fixed bottom tab bar with five sections; Settings stays
available from the header. The mobile tab bar is a floating, translucent surface and accounts for
device safe-area insets.

## Visual system

The design uses CSS custom properties in `src/styles.css` rather than a separate component
framework.

| Token | Light theme | Dark theme | Usage |
| --- | --- | --- | --- |
| Background | `#f5f7f3` | `#0b120f` | App canvas |
| Surface | `#ffffff` | `#141c18` | Cards, forms, navigation |
| Primary accent | `#0f6b4f` | `#5cc99d` | Primary actions and selected state |
| Text | `#14201a` | `#eef4ef` | Main content |
| Muted text | `#66736b` | `#93a39a` | Secondary labels |
| Warning/gold | `#b8862b` | `#e0b45a` | Caution and gold-related values |

The theme follows `prefers-color-scheme`. Cards use rounded corners and restrained shadows;
positive and negative financial changes have distinct semantic colors. `IBM Plex Sans` is used for
numbers with tabular figures, while `Be Vietnam Pro` is the primary text face.

On macOS, the PWA icons and Apple touch icon are resized from `scripts/assets/app-icon.png`.
Other platforms use the built-in icon renderer because the source-image conversion uses `sips`.
The in-app brand mark follows the same three-bar motif.

## Layout and responsive behavior

- The desktop shell reserves a fixed-width sidebar and a centered content area.
- At tablet/mobile widths, the sidebar is replaced by a sticky mobile header and bottom navigation.
- Multi-column cards collapse to a single column on narrow screens.
- Top-level page sections use a compact 10 px gap so dense financial screens stay scannable
  without crowding.
- Tables retain readable structure with horizontal overflow where needed.
- Mobile controls account for bottom navigation and `safe-area-inset` values.
- Form controls use the surrounding text font and share consistent border, radius, and focus styles.

The viewport uses `width=device-width` and `viewport-fit=cover`. Pinch zoom is disabled only when
the app runs in standalone PWA mode; normal browser pages retain zoom.

For normative mobile/PWA layout requirements, use
[Mobile/PWA layout rules](./mobile-layout-rules.md). It includes the reference captures,
breakpoints, navigation, page templates, controls, safe-area behavior, and acceptance checklist.

## Interaction patterns

- **Page headers** establish the screen title and expose primary actions.
- **Cards** group related data, charts, and summaries.
- **Dialogs** handle multi-step edits, confirmations, backup restore, and PDF export.
- **Badges and notices** distinguish captured/manual snapshots, warnings, and status.
- **Toasts** confirm completed actions or report recoverable issues.
- **Empty states** explain how to create the first record or snapshot.
- **Charts** pair visual trends with readable values and an adjacent selected-period summary.
- **Money formatting** is centralized so displays consistently use Vietnamese conventions and VND
  amounts.

## Accessibility and localization

The UI uses semantic navigation and buttons, labeled form controls, a skip link, visible
`:focus-visible` outlines, and accessible names for icon-only actions. Navigation and user-facing
labels are passed through the i18n provider. The interface is Vietnamese only: every user-facing
label is translated in `src/i18n/vi.ts`, and there is no language switch.

The standalone PWA's no-zoom setting is a product choice with an accessibility trade-off. The
regular browser experience deliberately keeps user zoom available.
