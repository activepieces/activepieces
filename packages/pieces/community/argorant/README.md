# pieces-argorant

[Argorant](https://argorant.com) is a B2B outreach platform: find the right people, get checked work emails, run cold email campaigns and work the replies.

## Setup

1. Sign in at [app.argorant.com](https://app.argorant.com) and open **Profile → API**.
2. Create an API key (it starts with `ag_live_`).
3. In Activepieces, add an Argorant connection and paste the key.

API reference: [docs.argorant.com](https://docs.argorant.com/docs/reference). Triggers use Argorant webhooks, which need the Pro plan or higher.

## Actions

- Find Contacts (free preview), Reveal Contacts, Find Work Email, Verify Email, Enrich Person or Company
- Add Lead to Campaign, Create List, Add People to List, Export List, Get Export
- Set Reply Status, Custom API Call

## Triggers

New Reply, Lead Interested, Reply Label Changed, Email Bounced, Lead Unsubscribed, Email Sent, Lead Added to Campaign, Campaign Status Changed, Campaign Paused, Campaign Resumed, List Ready, Export Ready, New Matches in Saved Search, Verification Completed. Each trigger registers its own Argorant webhook when the flow is turned on and removes it when the flow is turned off. Deliveries are checked against the X-Argorant-Signature header.

## Building

Run `turbo run lint --filter=@activepieces/piece-argorant`, `turbo run test --filter=@activepieces/piece-argorant` and `turbo run build --filter=@activepieces/piece-argorant` to build the library.
