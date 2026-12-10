import { isNil } from '@activepieces/core-utils'
import { ProcessorFn } from './types'

export const numberProcessor: ProcessorFn = (_property, value) => {
    if (isNil(value)) {
        return value
    }
    if (typeof value === 'string' && value.trim() === '') {
        return undefined
    }
    return Number(value)
}