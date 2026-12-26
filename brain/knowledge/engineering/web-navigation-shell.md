---
icon: 🧱
---

# Web Navigation Shell

The frame the web app renders every route inside. One shell, picked per route by its `handle`.

**`AppShellRoute`** (`components/app-shell.tsx`) wraps every app route. It reads the deepest route
`handle` (a `RouteHandle` from `lib/shell-handle.ts`) and its `shell` field picks the
frame: `project`, `builder` or `platform`. Route files set the handle from `shellHandles`, never by hand.

**`AppSidebar`** (`components/sidebar/app-sidebar.tsx`) is the left rail for every shell. `mode="app"`
renders `AppNav` (Chat, Agents, Explore, the projects list and the credits meter).
Analytics (formerly Impact) lives in `PlatformNav`, admins only.
`mode="platform"` renders `PlatformNav` (`components/sidebar/platform`), the platform-admin nav. It is
the only nav that understands paid gating. Its groups and items are a literal built inline on every
render, not a config.

`ap-sidebar-item` is the item primitive. The platform nav uses it, and so does `AppNav` for its link entries (Chat, MCP, Agents, Workflows, Tables, Explore); the project list is drawn separately.

## Gotchas
- **The pieces list is filtered by the current project too.** `piecesHooks.usePieces({})` sends `authenticationSession.getProjectId()`, so a project that hides a piece makes it vanish from icons and step lists for items of other projects. A page that shows items from many projects passes `skipProjectFilter` (to `usePieces` and to `PieceIconList`), which asks for the platform's list instead (ENG-1661).
- **`RoutePermissionGuard` checks your role in the current project only.** It reads `authenticationSession.getProjectId()`, so on a page that spans projects (`/all/flows`, `/all/tables`) it sends a member to /404 when their current project's role lacks the permission, even if other projects grant it. Cross-project pages skip it and rely on the server, which returns only what the member can read (ENG-1661).
- **Embeds never show the sidebar, so per-entry embed checks inside it are dead code.** `AppSidebar` returns nothing when `embedState.isEmbedded` or `hideSideNav`. An embed also runs on `memoryRouter` (`ApRouter`), so people cannot type a URL; the only way onto a page is the host calling the SDK's `navigate({ route })`, which accepts any route. Pages are hidden from embeds with the host's feature flags (`hideTables` → `HideTablesGuard`, `hideFolders`, `hideDuplicateFlow`, `hideExportAndImportFlow`), not with a guard per page; `/agents`, `/chat`, `/templates` and `/all/*` have none.

- **`workspace-shell/` does not exist, and anything still referring to it is stale.** PR #14330 reverted
  the four merges that introduced it (#14298, #14303, #14304, #14306) five days after they landed,
  deleting the folder along with `stage-context.tsx`, `stage-breadcrumb.tsx` and `chat-dock-context.tsx`,
  and restoring `sidebar/dashboard`. That revert was 106 files and touched **zero** platform-admin files,
  so it is not a precedent for admin-nav work; what it does show is why it was unrevertable in pieces,
  since it bundled a navigation model change together with global search and the builder canvas. Keep a
  navigation change scoped to one surface and it stays revertable on its own.
- **The app nav's project list and the platform admin nav are aligned by hand, not by shared code.** The
  project list in `AppNav` does not use `ap-sidebar-item`, so it only looks like the rest because PR #15028 tuned widths and spacing to match. Any
  change to admin nav metrics needs re-checking against the rail, and no type error or test will tell you
  it drifted.
- **Platform admin swaps the nav, it does not add a second column.** On a `platform` shell, `AppSidebar`
  renders `PlatformNav` in place of `AppNav`, because two left columns meant a narrower admin nav, and the
  admin nav already carries its own way back out. This is a documented departure from the
  `design/workspace-redesign` direction, which did show the app nav there. Entry in is the app nav's
  platform admin button; the way out is the "Back to app" link in the platform sidebar header, which
  resolves through `determineDefaultRoute`.
- **A role check inside a platform admin page is dead code.** `AppShell` redirects a non-admin away from
  any `platform` shell, and each admin route is also wrapped in `PlatformAdminGuard`
  (`app/guards/platform-admin-guard.tsx`), so every component below already knows the viewer is a platform
  admin. AI Center used to wrap itself in a guard keyed on `platformRole !== PlatformRole.ADMIN`,
  which can never be true where it sits, and that guard was the only thing standing in for a plan gate on
  that page: reading it, the page looks gated when nothing gates it. Same shape as the `isCommunity` checks
  under `BillingPageShell`. Before adding a guard to an admin page, check whether the layout above already
  decided it.

- **The crown on a nav item is a label, not a gate.** `ap-sidebar-item` draws it when `locked`, but the
  click still navigates, so what the user meets is whatever the destination page does: a
  `PlanFeatureSample` overlay, a banner with disabled actions, or nothing. Reading the sidebar tells you a
  feature is paid, not how its page behaves.
- **`/platform` redirects without `replace`, so Back lands you right back on it.** Every other admin
  redirect passes `replace` to `<Navigate>`, but the one on `/platform` in `platform-routes.tsx` does not,
  so the browser Back button re-enters the redirect instead of leaving the admin. A one-word fix.

- **`/projects/{projectId}` does not open that project.** The bare route renders `DefaultRoute`, which ignores
  the id in the URL and sends you to the session project's default page, and that is chat whenever chat is
  enabled. Link to a project with `/projects/{projectId}/automations`. Every built-in role has `READ_FLOW`,
  so only a custom role with no flow, table or folder read lands on `/404` there.

- **Admin sections are routes, not tabs.** Pieces, Workers, Health, AI Center and MCP Server used to switch
  sections with in-page tabs; each section is now a sidebar sub-item with its own path, and
  `LegacyTabRedirect` rewrites an old `?tab=` link to that path (MCP's tabs never had one). A new section gets a route and a
  sub-item, plus an entry in the page's `*_TAB_PATHS` map if it replaces a tab.

- **The active item is a `matchPath` on the pathname, so query strings never count.** A parent row is
  active for any path under it; a sub-item that shares its parent's path needs `end: true`, or it stays lit
  on every sibling. See `isRouteActive` in `ap-sidebar-item`.

- **Tailwind v4's `data-*:` variant matches the attribute's *presence*, so a component that always renders `data-active={bool}` styles every instance as active.** React writes `data-active="false"` for a false value rather than omitting the attribute, and `data-active:bg-sidebar-accent` compiles to `[data-active]` — so `SidebarMenuSubButton`, which defaults `isActive = false` and always spreads it, painted the accent background on *every* child row at once, leaving the URL as the only signal of which one you were on. Write `data-[active=true]:` whenever the attribute is always present. The same shape sits in `sidebarMenuButtonVariants`, where it is *not* harmless: `data-active:text-sidebar-accent-foreground` paints every row at the accent foreground, so a plain `text-*` class on a row — a muted treatment for a plan-locked entry, say — loses to it (0,2,0 beats 0,1,0) and silently does nothing. Fix the variant rather than reaching for `!` on the row: an `!important` colour also beats the base's `hover:text-sidebar-accent-foreground`, so the row silently stops responding to hover. Related: that cva has no active *background* at all, so a row cannot be highlighted through `isActive` alone — the platform rail sets the background with `cn()` and an explicit `hover:bg-sidebar-accent!`, because the base's `hover:bg-sidebar-accent` is (0,2,0) and a plain `bg-*` is (0,1,0); tailwind-merge does not collapse them, since the modifiers differ.
- **The animated icons in `components/icons/*` wrap their `<svg>` in a plain `<div>`, so a size class on the icon sizes the wrapper and not the drawing.** The wrapper takes `className`; the svg inside carries `width`/`height` from a `size` prop (28 in 32 of the 38, 16 in five, 20 in `zap.tsx` alone) and is then overridden by whatever `[&_svg]:size-*` the parent sets — a descendant selector, which outranks any plain class on the svg. A rail asking for 20px icons therefore rendered 16px ones until the *parent* said `[&_svg]:size-5` — which wins not on specificity (it is the identical selector to the base) but because `SidebarMenuButton` composes through `cn()` and tailwind-merge drops the base for the same key. On a component that does not run its classes through `cn()`, the two rules tie and the generated stylesheet's own ordering decides — not the order you write them in the class attribute. Worse, the svg is `display: inline`, so inside that wrapper it sits on the text baseline rather than centred: two pixels high, while any bare svg beside it (`McpSvg`, the user avatar) centres correctly — which reads as a rail where the icons are subtly, inconsistently off. `[&_svg]:block` removes the baseline gap for both shapes. Measure rather than eyeball: compare each icon's `getBoundingClientRect()` centre against its row's.
- **`SidebarContent` is already a scroll container, so wrapping it in another one gives you two scrollers.** It ships `overflow-auto`, and used to carry a `no-scrollbar` class that was defined nowhere (`styles.css` defines `scrollbar-none`); the dead class has since been removed. Note that the global "6px pill" in `styles.css` is not what Chrome draws: the same block sets the standard `scrollbar-width: thin` on `*`, and from Chrome 121 a standard `scrollbar-width` makes the browser ignore every `::-webkit-scrollbar` rule, so what renders is a ~10px track that takes layout width whenever the box overflows and shows arrow buttons at both ends once `*:hover` colours it. That track is why a scrolling list's right padding reads wider than its left. Reach for `ScrollArea` wherever a thin bar matters; its `type` decides whether it shows always or on hover. The platform rail had a hand-rolled `flex-1 overflow-y-auto` around it: two nested scrollers, wheel events chaining between them, and the visible thumb belonging to the outer box. Have exactly one scroller. The platform rail makes `SidebarContent` `overflow-hidden` and scrolls through `ScrollArea` instead, whose Radix scrollbar is an overlay: it takes no layout width and has no arrow buttons, so it can sit in the rail's right padding without unbalancing it. To say there is more below, pass `showGradient` to `ScrollArea`: it veils the bottom of the list into the sidebar colour only while the viewport can still scroll down, and `gradientClassName` sets its height (the default fifth of the viewport is far too tall for a nav rail).
- **Chat is off on platform-admin pages by design.** `CHAT_ALLOWED` in `shell-handle.ts` maps each shell to
  whether chat can open, and `useChatOn` reads it. A new shell must add itself there.
- **Dock ↔ full-page moves are one View Transition** (`layoutMove.run`). The chat, card and the chat
  notch beside it carry `view-transition-name` (`ap-chat`, `ap-card`, `ap-notch`). The rail does not: a snapshot of it would cross-fade two
  layouts and show every icon twice. It stays one live tree, and while `data-chat-move` is on `<html>` its
  container animates `width` with the same duration and easing as the card. Rows inside slide with their
  own height transitions, and labels, chevrons and badges keep their expanded width so the rail edge clips
  them. Phones, reduced motion and key-driven moves skip it.
- **A sidebar painted the same colour as the page is judged against the content card, not its own edge.** `bg-gray-2`, the sidebar's ground, is also the background behind the dashboard card, so the rail's right edge is invisible and the eye measures a row's right padding to the card's border. `ProjectDashboardLayout` puts the card flush against the rail (`pr-2 pt-3 pb-3`); a layout that pads the card on the left too (`p-2`) adds that padding to the rail's apparent right gutter, and the rail reads as lopsided however symmetric its own insets measure.

## Key files

- `packages/web/src/app/components/app-shell.tsx`: `AppShellRoute`, the one frame for every app route, and its admin redirect
- `packages/web/src/lib/shell-handle.ts`: `RouteHandle`, `shellHandles`, `parseHandle` and `CHAT_ALLOWED`
- `packages/web/src/app/components/sidebar`: `AppSidebar`, `AppNav`, the `platform` nav and the `ap-sidebar-item` primitive
- `packages/web/src/app/guards/platform-admin-guard.tsx`: `PlatformAdminGuard`, the admin-role check on each admin route
- `packages/web/src/features/workspace/lib/layout-move.ts`: `layoutMove`, the dock ↔ full-page View Transition
- `packages/web/src/lib/route-utils.ts`: `determineDefaultRoute`, where "Back to app" goes
