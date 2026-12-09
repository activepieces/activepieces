# Automatum

[Automatum](https://www.automatum.io) helps software companies sell on AWS,
Azure and Google Cloud marketplaces.

## Authentication

In Automatum, go to **Settings > Integrations > API Access**, create an OAuth
application, and copy its Client ID and Client Secret.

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
- Custom API Call

API documentation: https://docs.automatum.io/api/overview
