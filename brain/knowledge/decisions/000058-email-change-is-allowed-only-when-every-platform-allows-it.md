---
status: accepted
title: Email change is allowed only when every platform allows it
---

# Email change is allowed only when every platform allows it

## Decision
On Cloud a person may change their own sign-in email only when every platform they belong to allows it. A platform blocks when it manages the account (an `externalId` or a JWT identity), when its plan isn't self-serve, while its Enterprise Trial runs, or when it is a Team platform the person doesn't own. A deactivated membership counts only on the platform that verified the domain of the current email. The server decides on each request; Change always shows on Cloud and the dialog names each blocking platform with Contact support.

## Context
One `UserIdentity` holds the email for all of a person's platforms, so a change made for one platform changes it for all of them. Plans are added and renamed in the billing provider, and enterprise deals carry their own plan ids.

## Why
Self-serve is an allowlist (`isEligibleForSelfServeTrial`, AppSumo, Plus Chat, the legacy plan), so an unknown plan id blocks by default instead of letting a contract customer's member move out from under it. The web can't decide this: it sees one platform, not every membership, and the trial lives in the billing provider. The rejected option was hiding Change when the current platform blocks, which said nothing when another platform blocked and left people without a next step.

## Consequences
A person on many platforms is blocked by the strictest one. Every check is repeated on request-code and again on confirm, where it runs inside the per-person lock, so a block that appears after the code was sent still refuses the change. Self-hosted keeps the email read-only.
