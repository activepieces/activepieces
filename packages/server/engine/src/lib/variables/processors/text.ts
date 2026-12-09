import { isNil } from '@activepieces/core-utils'
import { ProcessorFn } from './types'

export const textProcessor: ProcessorFn = (property, value) => {
    if (isNil(value)) {
        return value
    }
    if (Array.isArray(value) && value.length === 1 && !isNil(value[0]) && typeof value[0] !== 'object') {
        return textProcessor(property, value[0])
    }
    if (typeof value === 'object') {
        return JSON.stringify(value)
    }

    const result = value.toString()
    if (result.length === 0 && !property.required) {
        return undefined
    }
    return result
}