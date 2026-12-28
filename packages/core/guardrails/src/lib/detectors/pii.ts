import { DataSensitivity, PiiEntity, ShieldSpan } from '../shield-types'
import { spanUtils } from './span-utils'

function detect({ text, entities }: { text: string, entities: PiiEntity[] }): ShieldSpan[] {
    const spans = entities.flatMap((entity) => DETECTORS[entity](text).map((range) => ({ ...range, label: entity })))
    return spanUtils.dedupe({ spans })
}

function emails(text: string): Range[] {
    return spanUtils.matches({ text, pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g })
}

function phones(text: string): Range[] {
    const separated = spanUtils.matches({ text, pattern: /(?<![\w+])(?:\+?1[\s.-])?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?![\w-])/g })
    const international = spanUtils.matches({ text, pattern: /(?<![\w+])\+\d{10,14}(?!\w)/g })
    return [...separated, ...international]
}

function creditCards(text: string): Range[] {
    return spanUtils.matches({ text, pattern: /(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/g })
        .filter((range) => {
            const digits = text.slice(range.start, range.end).replace(/\D/g, '')
            return digits.length >= 13 && digits.length <= 19 && /^(?:4|5[1-5]|2[2-7]|3[47]|6)/.test(digits) && luhnValid(digits)
        })
}

function ssns(text: string): Range[] {
    return spanUtils.matches({ text, pattern: /(?<![\d-])(\d{3})[- ](\d{2})[- ](\d{4})(?![\d-])/g })
        .filter((range) => {
            const [area, group, serial] = text.slice(range.start, range.end).split(/[- ]/)
            return area !== '000' && area !== '666' && !area.startsWith('9') && group !== '00' && serial !== '0000'
        })
}

function ipAddresses(text: string): Range[] {
    return spanUtils.matches({ text, pattern: /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g })
        .filter((range) => text.slice(range.start, range.end).split('.').every((octet) => Number(octet) <= 255 && String(Number(octet)) === octet))
}

function ibans(text: string): Range[] {
    return spanUtils.matches({ text, pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g })
        .filter((range) => ibanValid(text.slice(range.start, range.end).replace(/ /g, '')))
}

function routingNumbers(text: string): Range[] {
    return spanUtils.matches({ text, pattern: /\b(?:routing|aba|rtn)\b[^\d\n]{0,24}(\d{9})(?!\d)/gi, group: 1 })
        .filter((range) => abaValid(text.slice(range.start, range.end)))
}

function vins(text: string): Range[] {
    return spanUtils.matches({ text, pattern: /\b[A-HJ-NPR-Z0-9]{17}\b/g })
        .filter((range) => {
            const vin = text.slice(range.start, range.end)
            return /[A-Z]/.test(vin) && /\d/.test(vin) && vinValid(vin)
        })
}

function driverLicenses(text: string): Range[] {
    return spanUtils.matches({ text, pattern: /\b(?:driver'?s?\s+licen[cs]e|CDL|DL)(?:\s+(?:no\.?|number|#))?\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{4,15})\b/gi, group: 1 })
        .filter((range) => /\d/.test(text.slice(range.start, range.end)))
}

function bankAccounts(text: string): Range[] {
    return spanUtils.matches({ text, pattern: /\b(?:(?:bank\s+)?account|acct)\.?\s*(?:no\.?|number|num|#)?\s*[:#]?\s*(\d[\d -]{4,20}\d)(?![\d-])/gi, group: 1 })
        .filter((range) => {
            const digits = text.slice(range.start, range.end).replace(/\D/g, '').length
            return digits >= 6 && digits <= 17
        })
}

function swiftCodes(text: string): Range[] {
    return spanUtils.matches({ text, pattern: /\b(?:swift|bic)(?:\s+code)?\s*[:#]?\s*([A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b/gi, group: 1 })
}

function datesOfBirth(text: string): Range[] {
    return spanUtils.matches({ text, pattern: /\b(?:DOB|D\.O\.B\.?|date\s+of\s+birth|birth\s*date|born(?:\s+on)?)\s*[:#]?\s*(\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}|[A-Z][a-z]{2,8}\.?\s+\d{1,2},?\s+\d{4})/gi, group: 1 })
}

function sensitivityOf(label: string): DataSensitivity | null {
    if (label === 'SECRET') {
        return DataSensitivity.RESTRICTED
    }
    const entity = Object.values(PiiEntity).find((value) => value === label)
    return entity === undefined ? null : SENSITIVITY[entity]
}

function luhnValid(digits: string): boolean {
    const sum = [...digits].reverse().reduce((total, char, index) => {
        const value = Number(char)
        const doubled = index % 2 === 1 ? value * 2 : value
        return total + (doubled > 9 ? doubled - 9 : doubled)
    }, 0)
    return sum % 10 === 0
}

function ibanValid(iban: string): boolean {
    if (iban.length < 15 || iban.length > 34) {
        return false
    }
    const rearranged = `${iban.slice(4)}${iban.slice(0, 4)}`
    const numeric = [...rearranged].map((char) => (/[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char)).join('')
    const remainder = [...numeric].reduce((acc, char) => (acc * 10 + Number(char)) % 97, 0)
    return remainder === 1
}

function abaValid(digits: string): boolean {
    const weights = [3, 7, 1]
    const sum = [...digits].reduce((total, char, index) => total + Number(char) * weights[index % 3], 0)
    return sum % 10 === 0 && Number(digits) !== 0
}

function vinValid(vin: string): boolean {
    const values = [...vin].map((char) => (/\d/.test(char) ? Number(char) : VIN_LETTER_VALUES[char] ?? 0))
    const sum = values.reduce((total, value, index) => total + value * VIN_WEIGHTS[index], 0)
    const check = sum % 11
    return vin[8] === (check === 10 ? 'X' : String(check))
}

const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]
const VIN_LETTER_VALUES: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 }

const DETECTORS: Record<PiiEntity, (text: string) => Range[]> = {
    [PiiEntity.EMAIL_ADDRESS]: emails,
    [PiiEntity.PHONE_NUMBER]: phones,
    [PiiEntity.CREDIT_CARD]: creditCards,
    [PiiEntity.US_SSN]: ssns,
    [PiiEntity.IP_ADDRESS]: ipAddresses,
    [PiiEntity.IBAN]: ibans,
    [PiiEntity.US_BANK_ROUTING]: routingNumbers,
    [PiiEntity.VIN]: vins,
    [PiiEntity.DRIVER_LICENSE]: driverLicenses,
    [PiiEntity.BANK_ACCOUNT]: bankAccounts,
    [PiiEntity.SWIFT_BIC]: swiftCodes,
    [PiiEntity.DATE_OF_BIRTH]: datesOfBirth,
}

const SENSITIVITY: Record<PiiEntity, DataSensitivity> = {
    [PiiEntity.US_SSN]: DataSensitivity.RESTRICTED,
    [PiiEntity.CREDIT_CARD]: DataSensitivity.RESTRICTED,
    [PiiEntity.BANK_ACCOUNT]: DataSensitivity.RESTRICTED,
    [PiiEntity.US_BANK_ROUTING]: DataSensitivity.RESTRICTED,
    [PiiEntity.IBAN]: DataSensitivity.RESTRICTED,
    [PiiEntity.SWIFT_BIC]: DataSensitivity.RESTRICTED,
    [PiiEntity.DRIVER_LICENSE]: DataSensitivity.RESTRICTED,
    [PiiEntity.DATE_OF_BIRTH]: DataSensitivity.RESTRICTED,
    [PiiEntity.EMAIL_ADDRESS]: DataSensitivity.CONFIDENTIAL,
    [PiiEntity.PHONE_NUMBER]: DataSensitivity.CONFIDENTIAL,
    [PiiEntity.IP_ADDRESS]: DataSensitivity.CONFIDENTIAL,
    [PiiEntity.VIN]: DataSensitivity.CONFIDENTIAL,
}

export const piiDetector = { detect, sensitivityOf, SENSITIVITY }

type Range = { start: number, end: number }
