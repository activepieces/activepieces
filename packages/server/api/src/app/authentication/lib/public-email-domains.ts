import freeEmailDomains from 'free-email-domains'

const PUBLIC_EMAIL_DOMAINS: ReadonlySet<string> = new Set(freeEmailDomains)

function isPublic(domain: string): boolean {
    return PUBLIC_EMAIL_DOMAINS.has(domain.trim().toLowerCase())
}

export const publicEmailDomains = {
    isPublic,
}
