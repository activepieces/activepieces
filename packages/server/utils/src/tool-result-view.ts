import { isObject } from '@activepieces/core-utils'
import { largeResultUtils } from './large-result-utils'

function textOf(result: unknown): string | null {
    if (!isObject(result) || !Array.isArray(result['content'])) {
        return null
    }
    return result['content']
        .filter((part): part is { type: 'text', text: string } => isObject(part) && part['type'] === 'text' && typeof part['text'] === 'string')
        .map((part) => part.text)
        .join('\n')
}

function modelVisibleBytes(result: unknown): number | null {
    return largeResultUtils.byteSizeOf(textOf(result) ?? result)
}

export const MODEL_RESULT_OFFLOAD_BYTES = 32 * 1024

export const toolResultView = {
    textOf,
    modelVisibleBytes,
}
