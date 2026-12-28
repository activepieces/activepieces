# Web Frontend

You are working in the Activepieces web application (`packages/web`).

## Tech Stack

- **Framework**: React 18 with React Router v6
- **Build**: Vite
- **UI Components**: Shadcn/Radix UI (`src/components/ui/`)
- **State Management**: Zustand
- **Data Fetching**: TanStack Query (React Query)
- **Forms**: React Hook Form + Zod validation
- **Styling**: Tailwind CSS
- **Flow Builder**: XYFlow for visual flow editor
- **Internationalization**: i18next with ICU MessageFormat (`i18next-icu`)
- **Language**: TypeScript (strict)

## Project Structure

- `src/components/ui/` — Shared Shadcn/Radix UI primitives
- `src/features/` — Feature-based folders (flows, pieces, tables, auth, billing, etc.)
- `src/lib/` — Shared utilities and helpers
- `src/app/` — App-level routing and layout
- `test/` — Unit tests (see **Testing** below)

## Testing

- **Tests live under `packages/web/test/`, never under `src/`.** Mirror the source path so the test for `src/features/foo/bar.ts` lives at `test/features/foo/bar.test.ts`. Keeping tests out of `src/` stops them from being shipped in the app bundle and keeps the production source tree free of test noise.
- Import the subject under test via the `@/` alias (e.g. `import { x } from '@/features/foo/bar';`), not a relative path, so moving a file doesn't require updating tests.
- Run with `cd packages/web && npm test` (vitest, node environment).

## Tailwind / Styling

- **Always use `cn()` from `@/lib/utils` for className composition.** It uses `clsx` + `tailwind-merge` and handles conflicts and conditionals correctly. Never use template literals (`` `class-a ${someVar}` ``) or string concatenation for `className` props.
- **Use the predefined type scale, never an arbitrary font size.** This is Tailwind v4 with the stock type and radius scales; `src/styles.css` overrides neither. Pick the token, never `text-[13px]`: 10-12.5px → `text-xs` (metadata, eyebrows, badges), 13-13.5px → `text-sm` (**body default**), 15-15.5px → `text-base`, then `text-lg` (card titles), `text-xl` (section titles), `text-2xl` (page titles), `text-3xl` / `text-4xl` (display). Drop the class entirely when the component already sets it (a `Badge` is `text-xs` on its own). Same for arbitrary `leading-[...]` / `tracking-[...]`: use `leading-*`, `tracking-tight` for headings, `tracking-wide` / `tracking-wider` for uppercase eyebrows. Fractional spacing is valid in v4, so `size-4.5` beats `size-[18px]`. The one exception is a layout constraint with no token equivalent (`max-w-[628px]` for a reading measure, `lg:w-[344px]` for a sidebar) — those stay arbitrary and are idiomatic. Neither eslint nor `tsc` catches any of this, so it only ever surfaces in review.
- **Never use negative margins** (`-mt-`, `-mb-`, `-mx-`, `-my-`, `-ml-`, `-mr-`, etc.). They introduce subtle layout bugs and make spacing hard to reason about. Use `gap`, `padding`, or `space-*` utilities instead.
- **Colour is numbered steps, not names.** Read `brain/knowledge/design-system/colour.md` before writing a colour class: it holds the job of each step, the six exceptions, and the rules (no `dark:` colour utilities, `[data-theme='dark']`, `<LogoPlate>` for third-party logos).

## Components

- **Reuse existing components before creating new ones.** Before building a new component, search the repo for something that already covers the use case. Creating near-duplicate components for minor variations adds maintenance burden and visual inconsistency.
- **If an existing component isn't a perfect fit**, do not create a parallel one. Instead, propose extending the existing component (e.g. adding an optional prop) in a backwards-compatible way so existing usages are unaffected. Explain the trade-off to the user before making the change.
- **Overflowing text must use `TextWithTooltip`** (from `@/components/custom/text-with-tooltip`). Wrap any text that may overflow its container (emails, IDs, long names) in `<TextWithTooltip tooltipMessage={text}><p className="...">{text}</p></TextWithTooltip>`. It auto-detects truncation and only shows the tooltip when the text actually overflows. Ensure parent flex containers have `min-w-0` so `truncate` works correctly.
- **Copy-to-clipboard UI must use `CopyToClipboardInput`** (from `@/components/custom/clipboard/copy-to-clipboard`). Never hand-roll a readonly `<Input>` glued to a copy `<Button>` with `navigator.clipboard.writeText`. `CopyToClipboardInput` handles the copied-state toggle, tooltip, styling, and optional download button. Pass `useInput={true}` for single-line values (links, keys) or `useInput={false}` for multi-line content (textarea). Use `fileName` only when the value should also be downloadable.

## Statuses

- **Colours of a state come from `statusColors.of(status)`** (`src/lib/status-colors.ts`). `StatusBadge`, `StatusDot` and other status components take the status, never a colour or a tone.
- **Use `StatusBadge` when the badge tells the state of something. Use `Badge` when it is only a label.**
  - A state can be stored on the entity. The API sends it: a run is Succeeded or Failed, a connection is Active or Error, an invitation is Pending.
  - A state can also be derived. The API sends only facts, and the web app builds the state from them in one place in `src/lib/statuses.ts`. For example: credits are Warning or Error from the percentage used; a worker group is Online, Offline or Empty from the number of workers online and whether the group is in use; the save bar is Unsaved or Locked from unsaved changes and the plan; a batch is Never started or Failed to start from its batch signals.
  - A label tells no state: "Default", "Built in", "Yearly", "3 selected". A label keeps its own look.
  - Do not give a `Badge` a success, warning or danger look to show a state. Show the state with `StatusBadge`, so it looks the same on every screen.
- **When booleans or checks derived from data (for example, "is this config property null") together make a state the user sees, and every combination can happen, add an enum to `src/lib/statuses.ts` and build it in one function.** The same state then looks the same on every screen. If some combinations can never happen, the API should probably send one enum instead (see `packages/server/AGENTS.md`). Apply this only where it makes the code simpler.

## Accessible markup

- **Every interactive element has a role and an accessible name.** Use a real `<button>` / `<a>` (the Shadcn `Button`), never a clickable `div`. Link each `FormLabel` to its input through `FormControl`. Give an icon-only button an `aria-label` with a translation key.
- **A `data-testid` does not replace either.** E2E specs select by test id first (see "Writing a spec" in `packages/tests-e2e/README.md`), but screen readers and `getByRole` still need the role and the name. When you add a test id to an element, check that it has both.

## E2E specs

- **Before you change the text, `aria-label`, role or `data-testid` of an element, grep `packages/tests-e2e` for the old value**, and update the page object or spec in the same PR. A prop that replaces a default counts too: `buttonText` on `ConfirmationDeleteDialog` replaces its default "Remove". #17785 changed that button to "Reset", and the SearXNG spec failed on the Cloud gate.
- **Add the `ready-for-e2e` label to a PR that changes a screen a page object in `packages/tests-e2e/pages` covers.** The matrix runs on its own only when the PR touches `packages/tests-e2e`, so a web-only PR otherwise merges with no E2E check.
- **A red matrix is not "only flakes" until "did not run" is 0.** A failure in the parallel project skips every `@platform-state` spec. See the gotchas on `brain/knowledge/engineering/e2e-tests-and-monitors.md`.

## React Hook Form

- **Zod error messages must use `formErrors`** — For standard validation messages (e.g. required fields) use the `formErrors` constant from `@activepieces/shared`. For custom messages, add the key to `packages/web/public/locales/en/translation.json` first, then use the key string. `FormMessage` automatically calls `t()` on every error message, so the string must be a valid translation key.
- **Always use `zodResolver`** — Wire the Zod schema directly to the form: `useForm({ resolver: zodResolver(MySchema) })`.
- **Always set `defaultValues`** — Prevents uncontrolled→controlled warnings and ensures clean resets. Derive them from a helper, not inline literals.
- **Use `mode: 'onChange'`** — Gives immediate validation feedback as the user types.
- **Reset forms via `key`, not `form.reset()`** — When a dialog or parent re-opens, pass a new `key` to the form component so React remounts it cleanly:
  ```tsx
  <MyForm key={open ? 'open' : 'closed'} />
  ```
- **Separate dialog state from form logic — apply this from the start** — The dialog component owns `open` state; the form is a separate child component. This makes `key`-based resets trivial. **Do this when first writing the dialog, not as a follow-up.** Every `<Dialog>` that contains a `useForm(...)` must be structured this way:
  ```tsx
  // ✅ Correct — dialog wrapper + keyed form child
  const MyDialog: React.FC<Props> = ({ open, onOpenChange }) => (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <MyForm key={open ? 'open' : 'closed'} onOpenChange={onOpenChange} />
      </DialogContent>
    </Dialog>
  );
  ```
- **Always use `<FormField>` + `render` prop** — Wrap every field in `<FormField name="..." render={({ field }) => <FormItem>...</FormItem>} />`. Always include `<FormMessage />` inside `<FormItem>` to surface validation errors.
- **Subscribe to a field for conditional rendering; never read it with `form.getValues()`** — When a field value controls what other fields or UI is shown, subscribe to it. `form.getValues()` returns a non-reactive snapshot, so the derived UI keeps showing the old state until something unrelated happens to re-render the component. Do not mirror form values into separate `useState` either.
  - In the component that calls `useForm`, use `form.watch('fieldName')`.
  - In any component **below** that one (anything reaching the form through `useFormContext`), use `useWatch({ control: form.control, name: 'fieldName' })`. `form.watch()` does work there, but it re-renders the `useForm` owner and with it every `useFormContext` consumer in the form, not just the component that asked for the value.
- **Use `form.setValue()` for cascading field updates** — When changing one field should reset or update related fields (e.g. selecting a provider resets its config), call `form.setValue()` inside the `onValueChange` handler.
- **Server errors go to `root.serverError`** — Set API errors with `form.setError('root.serverError', { type: 'manual', message: '...' })`. Clear it at the top of `handleSubmit` with `form.clearErrors('root.serverError')`. Render it below the fields, outside `<ScrollArea>`.
- **Wrap the `<form>` element in `<Form {...form}>`** — Always spread the form instance onto the Shadcn `<Form>` wrapper, and use `form.handleSubmit(handleSubmit)` on the native `<form>`. The submit button must be inside the `<form>` with `type="submit"`. Cancel buttons must always have `type="button"` to prevent accidental form submission.


## React Patterns

### `useEffect`

`useEffect` is an escape hatch for **synchronizing with external systems** (browser APIs, WebSockets, third-party libraries, DOM manipulation). See [React docs](https://react.dev/reference/react/useEffect).

**Never use `useEffect` for:**

- **Deriving state from props or other state** — Calculate the value directly in the component body.
- **Reacting to user interactions** — Use event handlers (`onClick`, `onSubmit`, etc.) instead.
- **Reinitializing component state when a prop changes** — Instead, have the parent pass a new `key` to the component, which makes React unmount and remount it cleanly:
  ```tsx
  // ✅ Parent controls reset by changing key
  <MyComponent key={someId} />
  ```
- **Listening to value changes to trigger other state updates** — Derive the value directly during render or handle it in the event handler that caused the change. A chain of `useEffect` → `setState` → `useEffect` is always a sign of a design problem.
- **Transforming data for rendering** — Calculate it inline during render instead.
- **Passing data upward to a parent** — Lift state up or use a shared store.

## Data Fetch Failures

**Every component that fetches data the user came to see must render something when that fetch fails.** An empty table or a blank panel reads as deleted data — that is the failure mode this rule exists to prevent, and it has been reported by customers more than once. Never leave the error path to render nothing.

- Render `DataFetchErrorState` (`@/components/custom/data-fetch-error-state`) where the content would have been. It takes `entity` (an already-translated lowercase noun, reading inside "Couldn't load {entity}"), an optional `onRetry` (shown as a **Try again** button), and `variant`:
  - `block` (default) for pages, tables, tabs and panels.
  - `inline` for small spots: a card row, a dialog section, a popover notice.
- `DataTable` has `isError` and `errorStateEntity` as **required** props, so the compiler will not let you render a table without deciding. Pass `onRetry={refetch}` whenever the query exposes it. For a table whose rows are already-loaded props rather than its own query, `isError={false}` is the correct answer.
- Any surface that is **not** a `DataTable` — a card grid, a config panel, a tab, a chart — has no such guard. Branch on `isError` **before** the empty state, otherwise a failure silently renders the "you have nothing yet" copy.
- Branch on React Query's `isLoadingError`, not `isError`. A failed background refetch keeps the data already on screen and shows no error; only a failed first load (no data yet) shows `DataFetchErrorState`.
- Polled and live-status queries (`refetchInterval`) are the exception: on a failed refresh, keep the data and render `RefreshFailedNote` (`@/components/custom/refresh-failed-note`) when `isRefetchError`, passing `dataUpdatedAt`, so stale numbers never pass as current.
- A hook that returns a shaped object instead of the raw query result must pass that flag (and `refetch`) through under an honest name, or its callers cannot comply.
- Keep the copy short: "Couldn't load {entity}" plus **Try again**. Do not escalate it to a destructive/red treatment.
- **Do not** add an error state to auxiliary queries (feature flags, piece metadata, single-item fetches, filter options, user details) — those should fail silently.
- There is **no** global error toast. `QueryCache.onError` in `app/query-client.ts` only reports to Sentry via `errorReporting`. Do not reintroduce a toast: on top of the placeholder it is two notifications for one failure, and on its own it leaves the empty surface unexplained.

## Query Feature Guards

When a server endpoint is gated by `platformMustHaveFeatureEnabled` (returns HTTP 402 `FEATURE_DISABLED` when the plan lacks the feature), the corresponding `useQuery` hook **must** include `enabled: platform.plan.<flag>` so the request never fires when the feature is off. Without this, a list whose query is wired to `DataFetchErrorState` will show a misleading "Couldn't load …" placeholder on a page that is simply not entitled to the feature.

**Pattern** (see `secret-managers-hooks.ts`):
```ts
const { platform } = platformHooks.useCurrentPlatform();
return useQuery({
  queryKey: [...],
  queryFn: ...,
  enabled: platform.plan.someFeatureEnabled,
});
```

- `platformHooks.useCurrentPlatform()` returns instantly from cache (loaded by `InitialDataGuard`), safe to call in any hook.
- If the query already has an `enabled` condition, combine them: `enabled: !!existing && platform.plan.<flag>`.
- For pages with plan-gated content, also wrap with `LockedFeatureGuard` so users see an upgrade prompt instead of a broken/empty page.

## F-Pattern Layout

All user-facing layouts — pages, dialogs, cards, email templates — follow the **F-pattern reading model**. Content is left-aligned so users scan left-to-right then down the left edge. Avoid centering text blocks, headings, or body copy. CTAs (buttons) may be full-width but should not cause surrounding text to be centered.
## i18n / Translation Strings

This project uses **ICU MessageFormat** via `i18next-icu` (configured in `src/i18n.ts`). All translation strings in `packages/web/public/locales/en/translation.json` must follow ICU syntax, **not** default i18next syntax.

- **Variables use single braces**: `{variableName}` — never double braces `{{variableName}}`.
  ```json
  "Delete {name}": "Delete {name}"
  ```
- **Plurals use ICU `{var, plural, ...}` syntax** — never the `_one`/`_other` key suffix pattern.
  ```json
  "invitationsSentCount": "{count, plural, =1 {1 invitation sent} other {# invitations sent}}"
  ```
  - `=1` matches the exact value 1; `other` is the fallback.
  - `#` inside a plural branch is replaced with the numeric value of the selector variable.
- **Combining variables with plurals**: variables inside plural branches still use single braces.
  ```json
  "membersAddedCount": "{count, plural, =1 {1 member joined {projectName}} other {# members joined {projectName}}}"
  ```
- **Every translated string must appear in the code as `t('literal text')`.** The key extractor (`i18next-parser.config.js`, `keepRemoved: false`) only finds keys written as `t('...')` with a string literal, and deletes every other key from `translation.json`. A string kept in a constant or config array and rendered later as `t(item.label)` is invisible to it, so its key disappears on the next extraction.
- **Static copy in arrays or config objects goes in a function that calls `t('...')`, called inside the component's render.** Never call `t()` at module scope: that runs at import time, before the language has loaded, so the text stays in English. Render the returned strings as they are, without a second `t()`.
  ```tsx
  // ✅ Correct — the extractor finds each key, and t() runs during render
  function planCatalog() {
    return [{ label: t('Unlimited flows'), tooltip: t('Build as many automations as you want.') }];
  }
  function PlanCard() {
    return planCatalog().map((feature) => <span key={feature.label}>{feature.label}</span>);
  }

  // ❌ Wrong — the extractor never sees 'Unlimited flows', so the key is deleted
  const PLAN_CATALOG = [{ label: 'Unlimited flows' }];
  function PlanCard() {
    return PLAN_CATALOG.map((feature) => <span key={feature.label}>{t(feature.label)}</span>);
  }
  ```

## Guidelines

- Read existing code before making changes to understand patterns
- Reuse existing Shadcn/Radix components from `src/components/ui/` before creating new ones
- Follow existing feature folder conventions when adding new features
- Keep components focused and avoid over-engineering
