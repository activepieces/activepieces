import { ApplicationEventName, AuthenticationDomainEvent, AuthenticationSettingEvent, Platform, PlatformWithoutFederatedAuth } from '@activepieces/shared'

function buildAuthenticationEvents({ before, after }: AuthenticationEventsParams): AuthenticationAuditEventParams[] {
    return [
        ...toggleEvents({
            previous: before.emailAuthEnabled,
            next: after.emailAuthEnabled,
            enabledAction: ApplicationEventName.EMAIL_SIGN_IN_ENABLED,
            disabledAction: ApplicationEventName.EMAIL_SIGN_IN_DISABLED,
        }),
        ...toggleEvents({
            previous: before.googleAuthEnabled,
            next: after.googleAuthEnabled,
            enabledAction: ApplicationEventName.GOOGLE_SIGN_IN_ENABLED,
            disabledAction: ApplicationEventName.GOOGLE_SIGN_IN_DISABLED,
        }),
        ...allowedDomainEvents({ before, after }),
        ...toggleEvents({
            previous: before.enforceAllowedAuthDomains,
            next: after.enforceAllowedAuthDomains,
            enabledAction: ApplicationEventName.ALLOWED_DOMAIN_ENFORCEMENT_ENABLED,
            disabledAction: ApplicationEventName.ALLOWED_DOMAIN_ENFORCEMENT_DISABLED,
        }),
    ]
}

function toggleEvents({ previous, next, enabledAction, disabledAction }: ToggleEventsParams): AuthenticationAuditEventParams[] {
    if (previous === next) {
        return []
    }
    return [{ action: next ? enabledAction : disabledAction, data: {} }]
}

function allowedDomainEvents({ before, after }: AuthenticationEventsParams): AuthenticationAuditEventParams[] {
    const previous = before.allowedAuthDomains.map((domain) => domain.toLowerCase())
    const next = after.allowedAuthDomains.map((domain) => domain.toLowerCase())
    const added = after.allowedAuthDomains.filter((domain) => !previous.includes(domain.toLowerCase()))
    const removed = before.allowedAuthDomains.filter((domain) => !next.includes(domain.toLowerCase()))
    return [
        ...added.map((domain): AuthenticationAuditEventParams => ({ action: ApplicationEventName.ALLOWED_DOMAIN_ADDED, data: { domain } })),
        ...removed.map((domain): AuthenticationAuditEventParams => ({ action: ApplicationEventName.ALLOWED_DOMAIN_REMOVED, data: { domain } })),
    ]
}

export const authenticationAuditEvents = {
    build: buildAuthenticationEvents,
}

type AuthenticationEventsPlatform = Platform | PlatformWithoutFederatedAuth

type AuthenticationEventsParams = {
    before: AuthenticationEventsPlatform
    after: AuthenticationEventsPlatform
}

type ToggleEventsParams = {
    previous: boolean
    next: boolean
    enabledAction: AuthenticationSettingEvent['action']
    disabledAction: AuthenticationSettingEvent['action']
}

export type AuthenticationAuditEventParams = Pick<AuthenticationSettingEvent, 'action' | 'data'> | Pick<AuthenticationDomainEvent, 'action' | 'data'>
