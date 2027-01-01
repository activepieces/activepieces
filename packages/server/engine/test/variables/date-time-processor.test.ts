import { Property } from '@activepieces/pieces-framework'
import dayjs from 'dayjs'
import timezone from 'dayjs/plugin/timezone'
import utc from 'dayjs/plugin/utc'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dateTimeProcessor } from '../../src/lib/variables/processors/date-time'

dayjs.extend(utc)
dayjs.extend(timezone)

const property = Property.DateTime({ displayName: 'Date', required: false })
const processDate = (value: unknown): unknown => dateTimeProcessor(property, value)

describe('dateTimeProcessor', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it.each([
        ['1766534400000', '2025-12-24T00:00:00.000Z'],
        ['1766534400123', '2025-12-24T00:00:00.123Z'],
        ['1900010100000', '2030-03-17T20:35:00.000Z'],
        [1766534400000, '2025-12-24T00:00:00.000Z'],
    ])('reads 13 digits as milliseconds: %j', (value, expected) => {
        expect(processDate(value)).toBe(expected)
    })

    it.each([
        ['1766534400', '2025-12-24T00:00:00.000Z'],
        ['1766572215', '2025-12-24T10:30:15.000Z'],
        ['1000000000', '2001-09-09T01:46:40.000Z'],
        ['1900010099', '2030-03-17T20:34:59.000Z'],
        ['2025022910', '2034-03-03T18:21:50.000Z'],
        ['2025130110', '2034-03-05T00:08:30.000Z'],
        ['2100010110', '2036-07-18T16:08:30.000Z'],
        ['2025122424', '2034-03-04T22:00:24.000Z'],
        ['2025122410.000', '2034-03-04T22:00:10.000Z'],
        ['1766534400.123456', '2025-12-24T00:00:00.123Z'],
        ['1766534400.5', '2025-12-24T00:00:00.500Z'],
        [1766534400, '2025-12-24T00:00:00.000Z'],
        [1766534400.123, '2025-12-24T00:00:00.123Z'],
    ])('reads 10 digits, with or without decimals, as seconds: %j', (value, expected) => {
        expect(processDate(value)).toBe(expected)
    })

    it.each([
        ['2025122410', '2025-12-24T10:00:00.000Z'],
        ['2024022923', '2024-02-29T23:00:00.000Z'],
        ['1900010100', '1900-01-01T00:00:00.000Z'],
        ['2099123123', '2099-12-31T23:00:00.000Z'],
    ])('keeps a real YYYYMMDDHH date: %j', (value, expected) => {
        expect(processDate(value)).toBe(expected)
    })

    it('reads a number that makes a real YYYYMMDDHH date as that date', () => {
        expect(processDate(2025122410)).toBe('2025-12-24T10:00:00.000Z')
    })

    it('keeps every hour from 1900 to 2099 written as YYYYMMDDHH', () => {
        const misread: string[] = []
        for (let time = Date.UTC(1900, 0, 1); time < Date.UTC(2100, 0, 1); time += STEP_MS) {
            const iso = new Date(time).toISOString()
            const text = iso.replace(/\D/g, '').slice(0, 10)
            if (processDate(text) !== `${iso.slice(0, 13)}:00:00.000Z`) {
                misread.push(text)
            }
        }
        expect(misread).toEqual([])
    })

    it.each([
        '2025', '202512', '20251224', '202512241030', '20251224103015', '20251224103015123',
        '2025-12-24', '2025-12-24 10:00', '2025-12-24T10:30:15Z', '2025-12-24T10:00:00+02:00', '20251224T103015',
        '100000000', '1766534400123000', '1766534400123.7', 'Dec 24, 2025',
        20251224, 999999999, 202512241030, -1766534400000,
    ])('reads anything else as before: %j', (value) => {
        expect(processDate(value)).toBe(readBefore(value))
    })

    it.each(['abc', '24/12/2025', '20251224T100000Z', '-1766534400', ' 1766534400', '', null, undefined])('gives no date for %j, as before', (value) => {
        expect(processDate(value)).toBeUndefined()
    })
})

function readBefore(value: string | number): string {
    return dayjs.tz(value, 'UTC').toISOString()
}

const STEP_MS = 7 * 60 * 60 * 1000
