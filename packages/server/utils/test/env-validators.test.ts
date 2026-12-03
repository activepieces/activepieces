import { describe, expect, it } from 'vitest'
import { envValidators } from '../src/env-validators'

describe('envValidators.integer', () => {
    it.each(['1', '25', '65535'])('accepts the whole number %s', (value) => {
        expect(envValidators.integer({ min: 1 })(value)).toBe(true)
    })

    it.each(['0', '-1', '10.5', '30s', '', ' 5', 'Infinity', '1e3'])('refuses %j when the minimum is 1', (value) => {
        expect(envValidators.integer({ min: 1 })(value)).not.toBe(true)
    })

    it('refuses a value above the maximum', () => {
        expect(envValidators.integer({ min: 0, max: 100 })('101')).toBe('Value must be a whole number between 0 and 100')
    })
})

describe('envValidators.port', () => {
    it.each(['1', '5432', '65535'])('accepts %s', (value) => {
        expect(envValidators.port(value)).toBe(true)
    })

    it.each(['0', '65536', '-80', '80.5'])('refuses %s', (value) => {
        expect(envValidators.port(value)).not.toBe(true)
    })
})

describe('envValidators.boolean', () => {
    it.each(['true', 'false'])('accepts %s', (value) => {
        expect(envValidators.boolean(value)).toBe(true)
    })

    it.each(['TRUE', 'True', '1', 'yes', ''])('refuses %j', (value) => {
        expect(envValidators.boolean(value)).not.toBe(true)
    })
})

describe('envValidators.enumOf', () => {
    it('accepts a listed value and refuses any other, naming the allowed ones', () => {
        const validate = envValidators.enumOf(['DB', 'S3'])

        expect(validate('S3')).toBe(true)
        expect(validate('s3')).toBe('Value must be one of: DB, S3')
    })
})

describe('envValidators URLs', () => {
    it('accepts http and https URLs only', () => {
        expect(envValidators.httpUrl('https://example.com/path')).toBe(true)
        expect(envValidators.httpUrl('ftp://example.com')).not.toBe(true)
        expect(envValidators.httpUrl('example.com')).not.toBe(true)
    })

    it('accepts only the listed protocols', () => {
        const validate = envValidators.urlWithProtocol(['postgres:', 'postgresql:'])

        expect(validate('postgres://user:pass@db:5432/activepieces')).toBe(true)
        expect(validate('postgresql://db/activepieces')).toBe(true)
        expect(validate('mysql://db/activepieces')).not.toBe(true)
        expect(validate('db:5432')).not.toBe(true)
    })

    it('accepts an exact origin and refuses a trailing slash or a path', () => {
        expect(envValidators.origin('https://app.example.com')).toBe(true)
        expect(envValidators.origin('https://app.example.com/')).not.toBe(true)
        expect(envValidators.origin('https://app.example.com/embed')).not.toBe(true)
    })
})

describe('envValidators.listOf', () => {
    it('accepts a comma list when every trimmed entry is valid', () => {
        expect(envValidators.listOf(envValidators.hostAndPort)('sentinel-1:26379, sentinel-2:26379')).toBe(true)
    })

    it('ignores empty entries left by a trailing or doubled comma', () => {
        expect(envValidators.listOf(envValidators.origin)('https://a.example.com,,https://b.example.com,')).toBe(true)
    })

    it.each([',', ' , ,'])('refuses %j because no entry is left', (value) => {
        expect(envValidators.listOf(envValidators.hostAndPort)(value)).toBe('Value must list at least one entry')
    })

    it('returns the message of the first invalid entry', () => {
        expect(envValidators.listOf(envValidators.hostAndPort)('sentinel-1:26379,sentinel-2')).toBe('Value must be host:port')
    })
})

describe('envValidators.jsonObject', () => {
    it('accepts a JSON object and refuses arrays, scalars and invalid JSON', () => {
        expect(envValidators.jsonObject('{"@activepieces/piece-slack":{"webhookSecret":"s"}}')).toBe(true)
        expect(envValidators.jsonObject('[]')).not.toBe(true)
        expect(envValidators.jsonObject('"text"')).not.toBe(true)
        expect(envValidators.jsonObject('{broken')).not.toBe(true)
    })
})

describe('envValidators.collectErrors', () => {
    it('reports only the variables that are set and invalid', () => {
        const values: Record<string, string | undefined> = { A: 'true', B: 'yes', C: undefined }

        const errors = envValidators.collectErrors({
            validators: { A: envValidators.boolean, B: envValidators.boolean, C: envValidators.boolean },
            read: (name) => values[name],
        })

        expect(errors).toEqual({ B: 'Current value: yes. Expected: Value must be either "true" or "false"' })
    })
})
