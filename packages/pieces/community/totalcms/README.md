# pieces-totalcms

The Activepieces piece for [Total CMS](https://totalcms.co).

## Requirements

Requires Total CMS Pro, 3.7.0 or later.

- API keys are part of the Pro edition. Create one in the Total CMS admin under **Utilities → API Keys**.
- The instant triggers use event webhooks, which Total CMS added in 3.7.0. Their key must allow the **Webhooks** endpoint with the `GET`, `POST` and `DELETE` methods, and `GET` on each collection a trigger watches.
- Total CMS only sends events to an address on the public internet. When Activepieces runs on your own network, the site owner must allow its host with `webhooks.allowHosts` in the Total CMS configuration file.

## Building

Run `turbo run build --filter=@activepieces/piece-totalcms` to build the library.
