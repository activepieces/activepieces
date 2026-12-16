# pieces-aivideowatch

Official [AIVideoWatch](https://aivideowatch.com) community piece for [Activepieces](https://www.activepieces.com).

Query live, verified AI video output-second pricing (`$/sec`) across **90 platforms** and **32 canonical models** — featuring **[Seedance 2.5](https://aivideowatch.com/models/seedance-2-5)**, **[HappyWan (Wan 4.0)](https://aivideowatch.com/models/happywan)**, and independent **[anti-deception billing audits](https://aivideowatch.com/methodology)** — with **zero API key required** (`PieceAuth.None()`).

## Actions

- **Get Cheapest Platforms for Model** (`get_cheapest_platforms`): Returns the lowest verified `$/sec` retail subscription and pay-per-second API providers for a model (`seedance-2-5`, `happywan`, `wan-3-0`, etc.), with optional resolution filtering and entry-tier lock exclusion.
- **List All AI Video Models** (`list_models`): Lists canonical AI video models tracked on AIVideoWatch along with verified `$/sec` floors, arbitrage spread multiples, and the 90-platform market summary from `/api/v1/pricing.json`.
- **Estimate Clip Cost** (`estimate_clip_cost`): Calculates exact USD budgets for single clips or batches (`durationSeconds × clipCount`) across verified platforms with savings vs. market median and anti-deception lock warnings.
- **Custom API Call**: Direct unauthenticated access to `https://aivideowatch.com/api/v1/pricing.json` and `/models.json`.

## Standalone Verification

```bash
npm install
npm run typecheck
npm run build
npm test
```

## Contributing to `activepieces/activepieces`

To open a PR into `activepieces/activepieces`:

1. Copy this directory into `packages/pieces/community/aivideowatch/`.
2. In `package.json`, switch `@activepieces/pieces-common` and `@activepieces/pieces-framework` versions to `"workspace:*"` to match Activepieces monorepo conventions.
3. In `tsconfig.json`, add `"extends": "../../../../tsconfig.base.json"`.
4. Run `npm run build` / `nx build pieces-aivideowatch` and open a PR against `activepieces/activepieces`.

## Links

- Live Pricing Index: [https://aivideowatch.com](https://aivideowatch.com)
- API Documentation: [https://aivideowatch.com/api-docs](https://aivideowatch.com/api-docs)
- Seedance 2.5 Rates: [https://aivideowatch.com/models/seedance-2-5](https://aivideowatch.com/models/seedance-2-5)
- HappyWan (Wan 4.0) Rates: [https://aivideowatch.com/models/happywan](https://aivideowatch.com/models/happywan)
- GitHub: [https://github.com/watchingyourback1/ai-video-pricing-index](https://github.com/watchingyourback1/ai-video-pricing-index)