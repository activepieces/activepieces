import { describe, expect, it } from 'vitest'
import { platformSettingsResolver } from '../../../../src/app/platform/platform-settings'

describe('platformSettingsResolver.resolve', () => {
    it('uses the saved value over the env var and the default', () => {
        expect(platformSettingsResolver.resolve({ kind: 'NUMBER', saved: 90, envValue: '60', defaultValue: '30' }))
            .toEqual({ value: 90, source: 'SAVED' })
    })

    it('keeps a saved false over an env var set to true', () => {
        expect(platformSettingsResolver.resolve({ kind: 'BOOLEAN', saved: false, envValue: 'true', defaultValue: 'true' }))
            .toEqual({ value: false, source: 'SAVED' })
    })

    it('falls back to the env var when nothing is saved', () => {
        expect(platformSettingsResolver.resolve({ kind: 'NUMBER', saved: undefined, envValue: '60', defaultValue: '30' }))
            .toEqual({ value: 60, source: 'ENV' })
    })

    it('falls back to the default when neither is set', () => {
        expect(platformSettingsResolver.resolve({ kind: 'NUMBER', saved: undefined, envValue: undefined, defaultValue: '30' }))
            .toEqual({ value: 30, source: 'DEFAULT' })
    })

    it('returns no value when nothing is saved, set or defaulted', () => {
        expect(platformSettingsResolver.resolve({ kind: 'TEXT', saved: undefined, envValue: undefined, defaultValue: undefined }))
            .toEqual({ value: undefined, source: 'DEFAULT' })
    })

    it('parses boolean env values', () => {
        expect(platformSettingsResolver.resolve({ kind: 'BOOLEAN', saved: undefined, envValue: 'true', defaultValue: undefined }))
            .toEqual({ value: true, source: 'ENV' })
        expect(platformSettingsResolver.resolve({ kind: 'BOOLEAN', saved: undefined, envValue: 'false', defaultValue: undefined }))
            .toEqual({ value: false, source: 'ENV' })
    })

    it('keeps text and secret env values as written', () => {
        expect(platformSettingsResolver.resolve({ kind: 'SECRET', saved: undefined, envValue: 'p@ss', defaultValue: undefined }))
            .toEqual({ value: 'p@ss', source: 'ENV' })
    })

    it('ignores a non-numeric env value for a number setting', () => {
        expect(platformSettingsResolver.resolve({ kind: 'NUMBER', saved: undefined, envValue: 'abc', defaultValue: undefined }))
            .toEqual({ value: undefined, source: 'ENV' })
    })
})
