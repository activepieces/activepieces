# pieces-lcrs

[lcrs.fr](https://lcrs.fr) piece: French short link service. Create short links with tags, UTM
parameters and custom domains; find, update or delete them, read their clicks (by day, top
countries, referrers and devices) and get their QR codes; and start flows on link events (links created, updated, deleted,
expired, moderated or restored, destinations down or back up, click thresholds). Connection: an API
key of the lcrs.fr workspace (lcrs.fr → your workspace → Integrations).

Each published trigger creates one signed webhook in lcrs.fr (deleted when the flow is turned off);
deliveries are checked against their `Lcrs-Signature` header on the raw body.

Developed and tested in the lcrs.fr repository (`integrations/activepieces/`), with requests
checked against the published OpenAPI document (`https://lcrs.fr/api/v1/openapi.yaml`).

## Building

Run `turbo run build --filter=@activepieces/piece-lcrs` to build the library.
