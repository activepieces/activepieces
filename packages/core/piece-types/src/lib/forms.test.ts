import { describe, expect, it } from 'vitest'
import { createKeyForFormInput } from './forms'

describe('createKeyForFormInput', () => {
    it('keeps dots and brackets out of the key', () => {
        expect(createKeyForFormInput('Approx. budget')).toBe('approxBudget')
        expect(createKeyForFormInput('No. of guests')).toBe('noOfGuests')
        expect(createKeyForFormInput('Phone [mobile]')).toBe('phone mobile')
    })

    it('keeps the existing camel case and quote handling', () => {
        expect(createKeyForFormInput('Email address')).toBe('emailAddress')
        expect(createKeyForFormInput('He said "hi"')).toBe('heSaid hi')
    })
})
