import { publicEmailDomains } from '../../../../src/app/authentication/lib/public-email-domains'

describe('publicEmailDomains', () => {
    describe('isPublic', () => {
        it.each([
            ['gmail.com'],
            ['outlook.com'],
            ['hotmail.com'],
            ['proton.me'],
            ['mailinator.com'],
        ])('treats %s as a public email domain', (domain) => {
            expect(publicEmailDomains.isPublic(domain)).toBe(true)
        })

        it.each([
            ['att.com'],
            ['microsoft.com'],
            ['activepieces.com'],
        ])('treats %s as a business email domain', (domain) => {
            expect(publicEmailDomains.isPublic(domain)).toBe(false)
        })

        it('ignores case and surrounding spaces', () => {
            expect(publicEmailDomains.isPublic(' Gmail.COM ')).toBe(true)
        })

        it('matches the whole domain, not a subdomain', () => {
            expect(publicEmailDomains.isPublic('mail.gmail.com')).toBe(false)
        })
    })
})
