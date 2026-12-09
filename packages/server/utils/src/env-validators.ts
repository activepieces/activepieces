import { isNil, tryCatchSync } from '@activepieces/core-utils'

function enumOf(values: string[]): EnvValidator {
    return (value) => values.includes(value) ? true : `Value must be one of: ${values.join(', ')}`
}

function boolean(value: string): EnvValidationResult {
    return value === 'true' || value === 'false' ? true : 'Value must be either "true" or "false"'
}

function integer({ min, max = Number.MAX_SAFE_INTEGER }: IntegerParams): EnvValidator {
    return (value) => {
        const isValid = WHOLE_NUMBER_PATTERN.test(value) && Number(value) >= min && Number(value) <= max
        if (isValid) {
            return true
        }
        return max === Number.MAX_SAFE_INTEGER
            ? `Value must be a whole number of at least ${min}`
            : `Value must be a whole number between ${min} and ${max}`
    }
}

function nonEmpty(value: string): EnvValidationResult {
    return value.length > 0 ? true : 'Value must be a non-empty string'
}

function httpUrl(value: string): EnvValidationResult {
    return urlWithProtocol(['http:', 'https:'])(value) === true ? true : 'Value must be an http or https URL'
}

function urlWithProtocol(protocols: string[]): EnvValidator {
    return (value) => {
        const { data: url } = tryCatchSync(() => new URL(value))
        const isValid = !isNil(url) && protocols.includes(url.protocol)
        return isValid ? true : `Value must be a URL starting with one of: ${protocols.join(', ')}`
    }
}

function listOf(itemValidator: EnvValidator): EnvValidator {
    return (value) => {
        const items = value.split(',')
            .map((item) => item.trim())
            .filter((item) => item.length > 0)
        if (items.length === 0) {
            return 'Value must list at least one entry'
        }
        const failure = items
            .map((item) => itemValidator(item))
            .find((result) => result !== true)
        return failure ?? true
    }
}

function pattern({ regex, message }: PatternParams): EnvValidator {
    return (value) => regex.test(value) ? true : message
}

function jsonObject(value: string): EnvValidationResult {
    const { data } = tryCatchSync((): unknown => JSON.parse(value))
    const isValid = typeof data === 'object' && !isNil(data) && !Array.isArray(data)
    return isValid ? true : 'Value must be a JSON object'
}

function origin(value: string): EnvValidationResult {
    const { data: url } = tryCatchSync(() => new URL(value))
    return url?.origin === value ? true : 'Value must be an exact origin such as https://app.example.com'
}

function hostAndPort(value: string): EnvValidationResult {
    const [host, portText, ...rest] = value.split(':')
    const isValid = rest.length === 0 && !isNil(host) && host.length > 0 && port(portText ?? '') === true
    return isValid ? true : 'Value must be host:port'
}

function collectErrors({ validators, read }: CollectErrorsParams): Record<string, string> {
    return Object.fromEntries(Object.entries(validators).flatMap(([name, validate]) => {
        const value = read(name)
        if (isNil(value) || isNil(validate)) {
            return []
        }
        const result = validate(value)
        return result === true ? [] : [[name, `Current value: ${value}. Expected: ${result}`]]
    }))
}

const WHOLE_NUMBER_PATTERN = /^-?\d+$/

const port = integer({ min: 1, max: 65_535 })

export const envValidators = {
    enumOf,
    boolean,
    integer,
    port,
    nonEmpty,
    httpUrl,
    urlWithProtocol,
    listOf,
    pattern,
    jsonObject,
    origin,
    hostAndPort,
    collectErrors,
}

export type EnvValidationResult = true | string

export type EnvValidator = (value: string) => EnvValidationResult

type IntegerParams = {
    min: number
    max?: number
}

type PatternParams = {
    regex: RegExp
    message: string
}

type CollectErrorsParams = {
    validators: Partial<Record<string, EnvValidator>>
    read: (name: string) => string | undefined
}
