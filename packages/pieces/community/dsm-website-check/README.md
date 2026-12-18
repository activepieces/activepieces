# pieces-dsm-website-check

Activepieces community piece for **Deutsche Stadtmarketing Website Check** (`https://www.deutsche-stadtmarketing.de/digitalcheck/`).

## Capabilities

- **Action: `Run Website, SEO & BFSG Audit`** (`run_website_check`)
  - Audits any public website URL for SEO, AI crawler access (`robots.txt`), HTTPS/TLS/HSTS & server TTFB, German legal/privacy indicators (Impressum, Datenschutz, Google Fonts, active trackers), 9 automated BFSG/WCAG accessibility criteria, and DNS e-mail security (MX, SPF lookup count, DMARC, DKIM, MTA-STS, BIMI).
  - Works out-of-the-box without mandatory credentials in rate-limited public mode, or with an optional Bearer API key.

## Upstream PR Instructions (`activepieces/activepieces`)

1. Fork `https://github.com/activepieces/activepieces`.
2. Copy this entire directory into `packages/pieces/community/dsm-website-check/` in your fork.
3. Add `"@activepieces/piece-dsm-website-check": ["packages/pieces/community/dsm-website-check/src/index.ts"]` to `tsconfig.base.json` (or run `npm run create-piece` metadata sync).
4. Verify build & lint locally in the Activepieces repo:
   ```bash
   npx nx build pieces-dsm-website-check
   npx nx lint pieces-dsm-website-check
   ```
5. Open a Pull Request titled `feat(piece): add dsm-website-check (Website, SEO, BFSG & E-Mail Audit)`.

### Suggested PR Description
> Adds the `dsm-website-check` community piece backed by the public deterministic audit API of Deutsche Stadtmarketing (`https://www.deutsche-stadtmarketing.de/api/v1/check.php`).
>
> - **Action:** `Run Website, SEO & BFSG Audit` (`digitalcheck`, `bfsg`, `mail`)
> - **Auth:** Optional Bearer API key (works in free public mode out-of-the-box with `GET ?health=1` validation)
> - **Docs & Interactive Audit:** https://www.deutsche-stadtmarketing.de/digitalcheck/
