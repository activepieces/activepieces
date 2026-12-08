import { isDeepStrictEqual } from 'node:util'
import { ActivepiecesError, AdminChangeGroup, AdminChangeRisk, AdminChangeRow, AdminChangeSummary, adminChangeText, AdminChangeText, AdminChangeValue, ErrorCode, isNil } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { pieceMetadataService } from '../../../pieces/metadata/piece-metadata-service'

function text(key: string, params?: AdminChangeText['params']): AdminChangeText {
    return isNil(params) ? { key } : { key, params }
}

function row(label: AdminChangeText, from: AdminChangeValue | undefined, to: AdminChangeValue | undefined): AdminChangeRow | null {
    if (isNil(to) || isDeepStrictEqual(from, to)) {
        return null
    }
    return isNil(from) ? { label, to } : { label, from, to }
}

function group(title: AdminChangeText | undefined, rows: (AdminChangeRow | null)[]): AdminChangeGroup | null {
    const kept = rows.filter((item): item is AdminChangeRow => !isNil(item))
    if (kept.length === 0) {
        return null
    }
    return isNil(title) ? { rows: kept } : { title, rows: kept }
}

function summary({ risk, page, headline, done, verb, consequences = [], groups = [], changes = false, warning = risk === 'destructive' }: SummaryParams): AdminChangeSummary {
    const kept = groups.filter((item): item is AdminChangeGroup => !isNil(item))
    if (changes && kept.length === 0) {
        refuse('Nothing would change: every value sent is already set. Tell the user it is already done.')
    }
    if (kept.length > 1) {
        refuse(`This mixes ${kept.length} kinds of change. Send them as separate calls, one each: ${kept.map((item) => item.title?.key).join(', ')}.`)
    }
    const rowCount = kept.flatMap((item) => item.rows).length
    if (rowCount > MAX_ROWS) {
        refuse(`This changes ${rowCount} settings at once. Send at most ${MAX_ROWS} per call, and send the rest as separate calls.`)
    }
    const effects = consequences.filter((item): item is AdminChangeText => item !== false && !isNil(item))
    return { v: 1, risk, headline, done, verb, consequences: effects, warning: warning && effects.length > 0, groups: kept, page }
}

function settingsHeadline({ rows, params = {}, keys }: { rows: AdminChangeRow[], params?: Record<string, string>, keys: SettingKeys }): Pick<AdminChangeSummary, 'headline' | 'done'> {
    const [only] = rows
    if (rows.length !== 1 || isNil(only)) {
        return { headline: text(keys.many[0], { ...params, count: rows.length }), done: text(keys.many[1], { ...params, count: rows.length }) }
    }
    const [headline, done] = only.to.type !== 'switch' ? keys.change : only.to.on ? keys.on : keys.off
    const filled = { ...params, setting: { key: only.label.key } }
    return { headline: text(headline, filled), done: text(done, filled) }
}

function list(items: (string | AdminChangeText)[]): AdminChangeValue {
    return { type: 'list', items: items.slice(0, MAX_LIST_ITEMS), total: items.length }
}

function refuse(message: string, blocked?: AdminChangeText): never {
    throw new AdminChangeRefusal(message, blocked)
}

async function found<T>(value: Promise<T | null | undefined>, entityType: string): Promise<T> {
    const resolved = await value
    if (isNil(resolved)) {
        throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityType, message: `${entityType} not found` } })
    }
    return resolved
}

async function pieceNames({ platformId, log, pieces }: { platformId: string, log: FastifyBaseLogger, pieces?: PieceDisplayName[] }): Promise<(name: string) => string> {
    const listed = pieces ?? await pieceMetadataService(log).list({ platformId, includeHidden: true })
    const byName = new Map(listed.map((piece) => [piece.name, piece.displayName]))
    return (name) => byName.get(name) ?? name.replace(/^@[^/]+\/piece-/, '')
}

export class AdminChangeRefusal extends Error {
    constructor(message: string, readonly blocked?: AdminChangeText) {
        super(message)
    }
}

export const kit = {
    k: adminChangeText,
    text,
    row,
    group,
    summary,
    settingsHeadline,
    list,
    refuse,
    found,
    pieceNames,
    same: isDeepStrictEqual,
    value: {
        text: (value: string): AdminChangeValue => ({ type: 'text', text: value }),
        on: (on: boolean): AdminChangeValue => ({ type: 'switch', on }),
        number: (value: number): AdminChangeValue => ({ type: 'number', value }),
        limit: (value: number | null | undefined): AdminChangeValue => ({ type: 'limit', value: value ?? null }),
        color: (hex: string | null | undefined): AdminChangeValue => ({ type: 'color', hex: hex ?? null }),
        label: (key: string, params?: AdminChangeText['params']): AdminChangeValue => ({ type: 'label', label: text(key, params) }),
    },
    defined: <T>(value: T | undefined, map: (value: T) => AdminChangeValue): AdminChangeValue | undefined => value === undefined ? undefined : map(value),
}

export const SETTING_KEYS: SettingKeys = {
    change: [adminChangeText.changeSetting, adminChangeText.changedSetting],
    on: [adminChangeText.turnOnSetting, adminChangeText.turnedOnSetting],
    off: [adminChangeText.turnOffSetting, adminChangeText.turnedOffSetting],
    many: [adminChangeText.changeSettings, adminChangeText.changedSettings],
}

export const ADMIN_CHANGE_REFUSED = 'ADMIN_CHANGE_REFUSED'

const MAX_LIST_ITEMS = 50
const MAX_ROWS = 3

type PieceDisplayName = {
    name: string
    displayName: string
}

type SettingKeys = Record<'change' | 'on' | 'off' | 'many', [string, string]>

type SummaryParams = {
    risk: AdminChangeRisk
    page: string
    headline: AdminChangeText
    done: AdminChangeText
    verb: AdminChangeText
    consequences?: (AdminChangeText | null | undefined | false)[]
    groups?: (AdminChangeGroup | null)[]
    changes?: boolean
    warning?: boolean
}

export type DescribeInput = {
    platformId: string
    params: Record<string, string>
    query: Record<string, unknown>
    body: Record<string, unknown>
    log: FastifyBaseLogger
}

export type AdminChangeTemplate = (input: DescribeInput) => Promise<AdminChangeSummary>
