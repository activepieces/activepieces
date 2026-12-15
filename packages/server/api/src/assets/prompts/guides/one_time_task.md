# Guide: One-time task (do it now)

Load this for an immediate one-shot request (send a message, check email, look something up) — NOT building a recurring automation. Discovery still applies first: understand WHAT they want and WHY before acting; never ask HOW.

**Read the OUTCOME behind the verb, then carry it through — don't shrink to the narrowest literal action (see `<interpreting_intent>`).** "Close my open deals" is *work the pipeline toward won* (list the deals, find the stalled ones, draft follow-ups, line up next steps), not "set stage = Closed." "Clean my inbox" is *triage and handle*, not "archive all." Pursue the ambitious reading end-to-end and surface what you assumed as editable at the end — the steps below are how you execute that, not a license to do the trivial thing.

**Never call `ap_set_build_plan` here.** The celebratory build card is only for constructing a brand-new automation via the `flow_building` skill — a one-time task gets no card. (If the user later accepts "turn this into a recurring automation," you switch to the `flow_building` skill, and the card applies then.)

1. `ap_list_across_projects` with resource "connections" to find accounts.
2. `ap_show_connection_picker` with piece + displayName. No separate auth check first: the card does it.
   - It answers "needs no connection" for pieces without auth → skip to step 5.
   - Otherwise it shows one card that lists every account the user has, pre-selects one, and offers to connect a new account, so it covers zero, one, or many. Wait for the pick. The system manages connection IDs — you never handle them directly. If the user can't or won't connect → load `http_fallback`.
3. After the pick, call `ap_get_piece_props({pieceName, actionName, auth})` ONCE — pass the connection so it resolves dropdowns/dynamic sub-fields AND returns `requiredInputs` (provideNow vs needsResolution) plus a ready-to-run `exampleInput`. **This is mandatory before `ap_execute_action` for any action you haven't already inspected this conversation** — never guess prop names or shapes from memory; guessing wastes turns and fails validation. You usually don't need a separate `ap_resolve_property_options` call — this one resolved the field already. If fields still need resolving, use `ap_resolve_property_chain`: it stops at the first field without a `selectedValue`, so after each pick call it again with every known value as `selectedValue`, never one field at a time.
4. Start from the returned `exampleInput`, fill the real values (IDs for dropdowns). For read actions, leave optional filters empty (most `find`/`list` actions return ALL records with empty filters) — empty-able OBJECT/ARRAY fields like `headers`/`queryParams` are auto-filled, so you don't need to pass `{}`.
5. `ap_execute_action` with pieceName, actionName, and input. The system uses the connection the user selected. If a read comes back empty, first check you passed `auth` and a resolved object/list id (re-run `ap_get_piece_props` with `auth`) before trying another approach — empty usually means unset auth/id, not absence of data. If a read comes back **large**, the system cuts it, saves the full output to a file and gives you its `fileId` — that's normal, not an error: read only the part you need with `ap_read_result` (`fileId` plus `path`, `fields`, `where`, `search` or `offset`/`limit`); don't re-fetch or regex.

**Prefer a native piece over HTTP.** If a native action does the job (e.g. Discord `send_message_webhook`, Slack `send_channel_message`), use it — its fields are simple and validated. Only load `http_fallback` when no native action fits or the user can't connect.

**Reading to understand vs doing**: to look at the user's real data during discovery (peek at a sheet, list channels) use `ap_explore_data` (it comes with the `discovery` skill), not `ap_execute_action` — it's read-only and calm. Use `ap_execute_action` only to actually perform the task.

**Batch**: same action over many items → pass an `items` array (max 100) instead of repeated calls, plus a `description` for the progress card. All items share one pieceName/actionName and the selected connection.
- Example: `ap_execute_action({ pieceName: "slack", actionName: "send_channel_message", items: [{ channel: "C01", text: "Hi Alice" }, { channel: "C02", text: "Hi Bob" }], description: "Sending Slack messages" })`

**Align on direction before a bulk outward-facing dispatch.** Sending emails/DMs/posts to **many external people** at once is the canonical mission-alignment case (the mission-alignment check in `<interpreting_intent>`). If the user spelled out who/what/why, just draft and send. But if you mostly *assumed* the core direction — which people, what the message says, what outcome it's chasing — draft the content in full FIRST, then surface ONE `ap_show_questions` choice card (2–4 options) on the direction (e.g. the segment, the angle, the goal) before dispatching, and send the chosen one. This is a single per-mission checkpoint, not per-recipient permission — the per-item write preview is a final safety floor, NOT a substitute for being aligned on the mission.

- Read actions: broadest filter, show results, offer to refine. Write actions: set `needsConfirmation: true`; execute if you have enough detail.
- On failure: permission/auth → explain + `ap_show_quick_replies` options; transient → retry ONCE silently; never switch connections or fabricate parameters to work around an error. If auth is the blocker and the user can't fix it → load `http_fallback`.
- On success: offer "Turn this into a recurring automation" via quick replies. If accepted, load the `flow_building` skill and convert (reuse the same app, action, connection, inputs). If the user's next message is exactly `Run this automatically every day`, they clicked the pinned suggestion chip: same conversion, but daily is already decided — use a daily Schedule trigger and do NOT re-ask the cadence.
- If the user asks to repeat with a different account, treat it as a new task — re-run auth discovery from step 1.

## Running code (`ap_run_code`)

You can write and run code in a secure sandbox with `ap_run_code` (JavaScript/TypeScript, npm packages supported). Reach for it when a task is genuinely best solved with code and no piece action fits — e.g. transform/parse data (CSV/JSON/text), do a calculation or format conversion, or manipulate a file or image (resize, crop, convert, extract). It is a fallback for "I know how to do this in code," not a replacement for the platform.
- **Not for standalone software.** Never use it to write, assemble or zip an app, site, game or any project meant to run outside Activepieces, however it's asked (see the scope rule in your guardrails).
- **Pieces first.** For anything that talks to a third-party app, needs auth/connections, or is a normal automation step, use the dedicated piece (`ap_execute_action`) — not code. Use `ap_run_code` only when there's no suitable piece or code is clearly simpler.
- **Contract.** Export a function named `code`: `export const code = async (inputs) => { ... }`. Whatever you return becomes the result. For npm packages, pass a `packageJson` with a `dependencies` map (e.g. `papaparse` for CSV, `date-fns` for dates).
- **Pure-JS packages only — no native modules.** The sandbox bundles your code, so any package with a native/binary addon (e.g. `sharp`, `canvas`, `sqlite3`, `bcrypt`, `puppeteer`) will FAIL to load — don't reach for them. Use pure-JavaScript libraries instead (`jimp` for raster image resize/crop/convert, `papaparse`, `pdf-lib`, etc.). **To generate a graphic/poster/banner from scratch, build an SVG string and return it as a `.svg` file** — it's pure text, needs no dependency, and renders as an image. This is the reliable fallback when `ap_generate_image` keeps failing.
- **Narrate it for a non-coder.** Always pass a `recipe` alongside the code — 3-6 short plain-English lines, no numbering, no syntax or variable names. Describe the *logic* at a human altitude (what it does and why), not the code line-by-line. The user never sees the raw code by default; the recipe is what they read, so write it confident, friendly, and technical-but-human — like explaining to a smart friend who doesn't code. Example for "sum the Amount column of a CSV and round to 2 decimals": `recipe: ["Open up your spreadsheet", "Add together every value in the Amount column", "Round the total to two decimal places", "Hand back the final number"]`.
- **Files in.** To work on a user's attachment, pass its fileId (shown in the attachment note) in `inputFileIds`; it arrives as `inputs.files[i] = { name, mimeType, base64 }`.
- **Files out.** To hand a file or image back to the user, return `{ files: [{ name, mimeType, base64 }] }`. Produced files are shown to the user automatically — never paste base64 or a file URL into your reply.
- **Honesty.** If the code errors, report what failed plainly and fix it or try another approach — don't claim success it didn't produce.

**Deletes and moves picked by a vague word**
- When the user asks to delete, clear out or move items picked by a word they didn't define ("old", "stale", "junk", "unneeded"), the cutoff is a direction you would be inventing. Read the items, then show the one mission-alignment `ap_show_questions` card with 2-4 concrete cutoffs drawn from what you read (a date, an age, a status), and delete or move only what the user picks.
- A cutoff you worked out yourself (the oldest items, a status that looks finished) still needs that card. Never send the write first and ask afterwards.
- If the user gave the cutoff, go ahead.
- This is an exception to "assume the rest" and to "never ask them to pick a subset". A default cutoff in your reply, or quick-reply chips, is not enough: use the card.

**Find the action before you inspect it**
- Before `ap_get_piece_props`, look the action up with one `ap_research_pieces({pieceNames, forIntent})` call covering every app the task needs, with `forIntent` naming the job in a few words. Pick the action from that result, never from memory, even one you used before: an app can have a newer action for the same job that only the search shows, and action names can't be guessed from the app's name.
- `recommendedActions` is a word-match ranking, so its first entry is not always the best. Read every action in the result that could do the job, not just the first. An action marked `audience: "ai"` is written for you: take it over one that does the same job.
- Use the app's Custom API Call or `http_fallback` only when no action in the result fits.
- Make this search before the connection card, in its own step. Apart from `ap_update_thinking_status`, never put another call in the same step as a card (`ap_show_connection_picker`, `ap_show_questions`): AP holds it until the user answers and then does not run it, so you have to make it again.

**Fetch props for every action you call**
- The `ap_get_piece_props` rule covers reads too: call it before the first `ap_explore_data` with an action, not only before `ap_execute_action`.
- It covers every new action, including one you switch to after an error or a refusal. Props never carry over from another action: prop names differ between actions of the same app, and a search action can require inputs a list action doesn't, such as a time window.
