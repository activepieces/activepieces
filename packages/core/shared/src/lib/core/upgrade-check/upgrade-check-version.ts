import { UPGRADE_CHECK_SCHEMA_VERSION } from './upgrade-check'

function toCurrent({ check, translators = UPGRADE_CHECK_TRANSLATORS, current = UPGRADE_CHECK_SCHEMA_VERSION }: ToCurrentParams): Record<string, unknown> | null {
    if (!isRecord(check)) {
        return null
    }
    const { schemaVersion: version } = check
    if (!isVersion(version) || version > current) {
        return null
    }
    const steps = Array.from({ length: current - version }, (_, index) => version + index)
    if (steps.some((from) => translators[from] === undefined)) {
        return null
    }
    return steps.reduce<Record<string, unknown>>((translated, from) => ({ ...translators[from](translated), schemaVersion: from + 1 }), check)
}

function isVersion(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export const UPGRADE_CHECK_TRANSLATORS: UpgradeCheckTranslators = {}

export const upgradeCheckVersion = { toCurrent }

export type UpgradeCheckTranslator = (check: Record<string, unknown>) => Record<string, unknown>

export type UpgradeCheckTranslators = Readonly<Record<number, UpgradeCheckTranslator>>

type ToCurrentParams = {
    check: unknown
    translators?: UpgradeCheckTranslators
    current?: number
}
