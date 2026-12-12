# Agent instructions

## Mandatory mobile/PWA rules

For any task that changes UI, responsive layout, CSS, React components, pages, dialogs,
navigation, PWA behavior, or Playwright tests:

1. Read [`docs/mobile-layout-rules.md`](./docs/mobile-layout-rules.md) before editing.
2. Treat every rule in that document as mandatory.
3. Read [`docs/design.md`](./docs/design.md) for product-level design context.
4. Use the screenshots in [`docs/mobile-ui-reference/`](./docs/mobile-ui-reference/) as the
   visual baseline.
5. Do not infer mobile behavior from desktop CSS or desktop screenshots.
6. If a reference screenshot conflicts with a rule, the rule wins.

## Required workflow

- Apply the rules to every mobile/PWA implementation, including new pages and components.
- Validate at 320, 390, 430, 768, and 900 px wide.
- Validate the primary 390 x 844 baseline.
- Check normal browser and standalone PWA behavior where relevant.
- Run `npm run build`.
- Run the mobile Playwright project with `npm run e2e -- --project=mobile`.
- Complete the acceptance checklist in `docs/mobile-layout-rules.md`.

## Completion report

Do not claim completion without reporting:

- Which mobile/PWA rule sections were applied.
- Which validation commands passed.
- Any viewport or behavior that could not be validated.
