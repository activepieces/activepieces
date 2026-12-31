# pieces-lusor

Activepieces community piece for [Lusor](https://lusor.ai). Control real iPhone and Android apps and extract mobile app data inside Activepieces flows.

## Authentication

Create a Lusor workspace API key in **Settings > API Keys** in the Lusor dashboard. The piece sends the key in the `X-Api-Key` header and validates the connection against `GET /v1/me`.

## Actions

- **List Phones** (`GET /v1/devices`): List all phones in the workspace, including paired own phones and Lusor Cloud Phones.
- **Run Phone Task** (`POST /v1/agent`): Run an autonomous task on a phone with optional device selection, `Idempotency-Key` request key, credit cap, and JSON Schema output.
- **Get Phone Task Result** (`GET /v1/agent/{id}`): Fetch the status and result of a phone task by task ID.
- **Stop Session** (`POST /v1/sessions/{id}/stop`): Stop a running phone session.
- **Scrape Screen** (`POST /v1/scrape`, `GET /v1/scrape/{id}`): Open an `app://` screen or HTTPS URL and extract Markdown, JSON, screenshots, or video data.
- **Search Mobile Videos** (`POST /v1/search`, `GET /v1/search/{id}`): Search videos inside TikTok, Instagram, or YouTube on a real phone.
- **Crawl Mobile App** (`POST /v1/crawl`, `GET /v1/crawl/{id}`): Walk multiple screens inside a mobile app from a starting `app://` address.
- **Map App Screens** (`POST /v1/map`): List known `app://` screen addresses from the Lusor app index without touching a phone.
- **Interact With Phone** (`POST /v1/interact`, `POST /v1/interact/{id}`, `GET /v1/interact/{id}`, `POST /v1/interact/{id}/stop`): Start, continue, check, or stop multi-turn interactions with `prompt`, JavaScript `phone.*` `code`, or 0-based `direct` actions.

## Building

Run `npx turbo run build --filter=@activepieces/piece-lusor` to build the piece.

Run `npx turbo run test --filter=@activepieces/piece-lusor` to run unit tests.
