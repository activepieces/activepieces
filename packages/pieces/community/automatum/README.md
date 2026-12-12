# Automatum

[Automatum](https://www.automatum.io) helps software companies sell on AWS,
Azure and Google Cloud marketplaces.

## Authentication

In Automatum, go to **Settings > Integrations > API Access**, create an OAuth
application, and copy its Client ID and Client Secret. Keep all scopes
selected. **Create Customer** needs the **Write Customers** scope.

Leave **API URL** empty to use `https://api.automatum.io`. Set it only for a
dedicated Automatum environment. It must start with `https://`.

## Triggers

- New / Updated / Cancelled Marketplace Subscription
- New Private Offer
- Failed Metering Event

Each trigger registers a webhook in Automatum with a random secret, checks the
`X-Automatum-Signature` header on every call, and deletes the webhook when the
flow is turned off.

## Actions

- Create / Find / Get / List Customers
- Get / List Subscriptions
- Get / List Private Offers
- Submit Usage (Metering) Event


API documentation: https://docs.automatum.io/api/overview
