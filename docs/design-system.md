# OfferTrust design system

## Decision note

The spec called for a rule-of-three design process with user picks. With the ship deadline of 16:00 IST the user asked the agents to decide autonomously, so the three-directions and three-variations rounds were skipped. This system is the single direction chosen by the UI-CORE agent: a calm "verified document" look. If the user wants the rounds run later, replace the tokens in `src/lib/design-tokens.ts` and `src/app/globals.css` (they are the only place colours live).

## Look

- Deep ink-navy text on warm off-white, white cards, one teal accent for primary actions.
- Amber means pending, red-brown means rejected or blacklisted, green means verified, slate-blue means informational.
- A scalloped "seal" icon marks verified states, like a stamp on a document. It is an inline SVG with `aria-hidden` and always sits next to its text label.
- System font stack only (no web-font request). 8px radii. No gradients.
- Dark mode follows `prefers-color-scheme`; there is no toggle.

## Tokens

Source of truth: `src/lib/design-tokens.ts` (mirrored in `@theme` in `src/app/globals.css`). `tests/unit/contrast.test.ts` checks every pair in both modes (4.5:1 for text, 3:1 for input outlines and the focus ring) and that the CSS values match the TS values.

Tailwind utilities: `bg-bg`, `bg-surface`, `border-border`, `border-border-strong`, `text-text`, `text-text-muted`, `bg-primary text-primary-foreground`, `bg-{success,warning,danger,info}` with `text-{…}-foreground`.

## Components (`src/components/ui`, import from `@/components/ui`)

| Component      | Props                                                                                                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`       | `variant?: "primary" \| "secondary" \| "danger" \| "ghost"` plus all `<button>` props (`type` defaults to `button`)                                                                                                 |
| `LinkButton`   | `variant?` plus all `next/link` props                                                                                                                                                                               |
| `Field`        | `label`, `name` (also the id), `hint?`, `error?`, `as?: "input" \| "select" \| "textarea"` plus native props. Hint and error are linked with `aria-describedby`; an error sets `aria-invalid`                       |
| `StatusBadge`  | `status: string` (VERIFIED, PENDING_VERIFICATION, REJECTED, EXPIRED, OFFERED, ACCEPTED, DECLINED, WITHDRAWN, JOINED, PENDING, APPROVED, REVOKED, SUSPENDED, ACTIVE, BLACKLISTED, UNDER_APPEAL), `explain?: boolean` |
| `Card`         | `<section>` props                                                                                                                                                                                                   |
| `PageHeader`   | `title` (the page's only h1), `description?`, `actions?`                                                                                                                                                            |
| `Alert`        | `tone?: info \| success \| warning \| danger`, `title?`, children. danger and warning use `role="alert"`, others `role="status"`                                                                                    |
| `EmptyState`   | `title`, children?, `action?`                                                                                                                                                                                       |
| `LiveRegion`   | children; render it empty on first paint and change its text to announce                                                                                                                                            |
| `DataTable<T>` | `caption`, `columns: {header, render(row), rowHeader?}[]`, `rows`, `rowKey(row)`, `empty?: string`                                                                                                                  |
| `Pagination`   | `basePath`, `page`, `hasNext`, `params?`; `pageParams(rawPage, size)` returns `{page, limit, offset}`                                                                                                               |

## Accessibility rules

- One `h1` per page (`PageHeader`). Landmarks come from the shell: `header`, `nav`, `main#main`, `footer`. The skip link lives in the root layout.
- Status is never colour alone: icon plus text.
- Every control has a `<label>`; errors are text, linked by `aria-describedby`, and form-level errors are focused so screen readers read them.
- Focus ring: 2px solid with 2px offset on `:focus-visible`, never removed. Tap targets are at least 44px.
- `prefers-reduced-motion` disables animation; `forced-colors` keeps borders and uses system focus colour.
- Tables have `<caption>` and `scope` headers and scroll inside their own container at narrow widths.
