# lxmone.xyz

Generate AI videos, images, and speech, and look up live model availability and USD pricing using [lxmone.xyz](https://lxmone.xyz).

## Connection

1. Sign in to [lxmone.xyz](https://lxmone.xyz/register) and create an API key.
2. Paste the API key into the connection. Connection validation sends a zero-billable `GET /v1/models` request.

## Actions

- **Generate Video** (`POST /v1/videos`): Single-attempt video generation with optional `Idempotency-Key` header and optional bounded status polling (`429`/`409` backoff only; halts immediately on `unverified` or `failed`).
- **Get Video Task** (`GET /v1/videos/{taskId}`): Retrieve status and output URL for an existing video task.
- **Generate Image** (`POST /v1/images/generations`): Single-attempt image generation with `seedream-5.5`, `gpt-image-2.6`, and `nano-banana-3`.
- **Generate Speech** (`POST /v1/audio/speech`): Single-attempt speech synthesis with `seed-tts-3.0` and `seed-audio-1.5`.
- **Get Pricing** (`GET /api/v1/docs/model-catalog?lang=en`): Zero-auth live model catalog and USD pricing lookup.

## Development

Run `npx turbo run build --filter=@activepieces/piece-lxmone` to build the piece.

Run `npx turbo run lint --filter=@activepieces/piece-lxmone` to lint the piece.

Run `npx turbo run test --filter=@activepieces/piece-lxmone` to run unit tests.
