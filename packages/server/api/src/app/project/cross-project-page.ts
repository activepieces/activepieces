import { isNil } from '@activepieces/core-utils'

function size(requested: number | undefined): number {
    if (isNil(requested) || requested < 1) {
        return MAX_PAGE_SIZE
    }
    return Math.min(Math.floor(requested), MAX_PAGE_SIZE)
}

const MAX_PAGE_SIZE = 1000

export const crossProjectPage = { size, MAX_PAGE_SIZE }
