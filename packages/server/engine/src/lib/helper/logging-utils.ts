import { ERROR_MESSAGES_TO_REDACT } from '@activepieces/core-execution'
import { utils } from '../utils'

const DEFAULT_INPUT_TRUNCATE_THRESHOLD_KB = 2
const INPUT_TRUNCATE_THRESHOLD_BYTES = Number(
    process.env.AP_FLOW_RUN_LOG_INPUT_TRUNCATE_THRESHOLD_KB ?? DEFAULT_INPUT_TRUNCATE_THRESHOLD_KB,
) * 1024

const DEFAULT_MAX_LOG_SIZE_MB = 50
const ERROR_OFFSET = 256 * 1024
const MAX_LOG_SIZE = Number(process.env.AP_MAX_FLOW_RUN_LOG_SIZE_MB ?? DEFAULT_MAX_LOG_SIZE_MB) * 1024 * 1024
const MAX_SIZE_FOR_ALL_ENTRIES = MAX_LOG_SIZE - ERROR_OFFSET

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function formatSize(bytes: number): string {
    const kb = bytes / 1024
    if (kb < 1024) {
        return `${Math.round(kb)} KB`
    }
    return `${(kb / 1024).toFixed(1)} MB`
}

export const loggingUtils = {
    maybeTruncateInput(input: unknown, threshold: number = INPUT_TRUNCATE_THRESHOLD_BYTES): unknown {
        if (!isPlainRecord(input)) {
            return input
        }
        let copy: Record<string, unknown> | undefined
        for (const [key, value] of Object.entries(input)) {
            const size = utils.sizeof(value)
            if (size > threshold) {
                copy ??= { ...input }
                copy[key] = `(truncated, original size ${formatSize(size)})`
            }
        }
        return copy ?? input
    },
    maxLogSizeMb: MAX_LOG_SIZE / (1024 * 1024),
    isWithinSizeLimit(logSizeBytes: number, maxSize: number = MAX_SIZE_FOR_ALL_ENTRIES): boolean {
        return logSizeBytes <= maxSize
    },
    redactConsoleErrorArgs(args: unknown[]): unknown[] {
        const [firstArg] = args
        if (typeof firstArg === 'string' && ERROR_MESSAGES_TO_REDACT.some((marker) => firstArg.includes(marker))) {
            return [firstArg, 'REDACTED']
        }
        return [...args]
    },
}
