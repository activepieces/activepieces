import { largeResultUtils } from './large-result-utils'

function textOf(result: unknown): string | null {
    return largeResultUtils.textPartsOf(result)?.join('\n') ?? null
}

function modelVisibleBytes(result: unknown): number | null {
    return largeResultUtils.byteSizeOf(textOf(result) ?? result)
}

export const toolResultView = {
    textOf,
    modelVisibleBytes,
}
