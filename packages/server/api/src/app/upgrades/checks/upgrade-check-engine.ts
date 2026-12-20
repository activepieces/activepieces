import { tryCatch } from '@activepieces/core-utils'
import {
    BreakingChangeImpact,
    UPGRADE_CHECK_SCHEMA_VERSION,
    UpgradeCheckKind,
    UpgradeCheckLeaf,
    UpgradeCheckResult,
    UpgradeCheckStatus,
    upgradeCheckVersion,
    UpgradeFinding,
    UpgradeFindingLevel,
    UpgradeFindingSubject,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { codeCheck } from './code-check'
import { connectionsCheck } from './connections-check'
import { envCheck } from './env-check'
import { infraCheck } from './infra-check'
import { rowsCheck } from './rows-check'
import { stepsCheck } from './steps-check'
import { UnsupportedCheckError, UpgradeCheckMatch } from './upgrade-check-types'

export const upgradeCheckEngine = (log: FastifyBaseLogger) => ({
    async evaluate({ platformId, breakingChange }: { platformId: string, breakingChange: EvaluatedBreakingChange }): Promise<UpgradeCheckResult> {
        const context: EvaluationContext = { platformId, breakingChange, log }
        const check = upgradeCheckVersion.toCurrent({ check: breakingChange.check })
        const result = check === null
            ? unsupported({ checkId: ROOT_CHECK_ID, context })
            : await evaluateNode({ raw: check, checkId: ROOT_CHECK_ID, context })
        return {
            itemId: breakingChange.id,
            status: result.status,
            ...(result.status === UpgradeCheckStatus.UNSUPPORTED ? { runnableFrom: breakingChange.release } : {}),
            findings: result.status === UpgradeCheckStatus.PASS ? [] : result.findings,
        }
    },
})

async function evaluateNode({ raw, checkId, context }: { raw: unknown, checkId: string, context: EvaluationContext }): Promise<NodeResult> {
    if (isRecord(raw) && (raw.kind === UpgradeCheckKind.ALL_OF || raw.kind === UpgradeCheckKind.ANY_OF)) {
        if (!isKnownComposite({ composite: raw }) || !Array.isArray(raw.checks)) {
            return unsupported({ checkId, context })
        }
        const children: NodeResult[] = []
        for (const [index, child] of raw.checks.entries()) {
            children.push(await evaluateNode({ raw: child, checkId: `${checkId}.checks.${index}`, context }))
        }
        return raw.kind === UpgradeCheckKind.ALL_OF ? allOf({ children }) : anyOf({ children })
    }
    const parsed = UpgradeCheckLeaf.safeParse(raw)
    if (!parsed.success) {
        return unsupported({ checkId, context })
    }
    const run = evaluatorFor({ leaf: parsed.data, context })
    const { data: matches, error } = await tryCatch(run)
    if (error instanceof UnsupportedCheckError) {
        return unsupported({ checkId, context })
    }
    if (error !== null) {
        context.log.warn({ error, breakingChange: { id: context.breakingChange.id }, check: { id: checkId } }, 'Upgrade check failed to run')
        return { status: UpgradeCheckStatus.ERROR, findings: [finding({ checkId, context, level: UpgradeFindingLevel.ERROR, subject: {}, detail: `The check failed to run: ${messageOf({ error })}` })] }
    }
    if (matches.length === 0) {
        return { status: UpgradeCheckStatus.PASS, findings: [] }
    }
    const affected = matches.some((match) => match.unsupported !== true)
    return {
        status: affected ? UpgradeCheckStatus.AFFECTED : UpgradeCheckStatus.UNSUPPORTED,
        findings: matches.map((match) => finding({ checkId, context, level: match.unsupported === true ? UpgradeFindingLevel.UNSUPPORTED : UpgradeFindingLevel.AFFECTED, subject: match.subject, detail: match.detail })),
    }
}

function evaluatorFor({ leaf, context }: { leaf: UpgradeCheckLeaf, context: EvaluationContext }): () => Promise<UpgradeCheckMatch[]> {
    const { platformId, log } = context
    switch (leaf.kind) {
        case UpgradeCheckKind.ENV:
            return () => envCheck.evaluate({ check: leaf, platformId, log })
        case UpgradeCheckKind.STEPS:
            return () => stepsCheck.evaluate({ check: leaf, platformId })
        case UpgradeCheckKind.CODE:
            return () => codeCheck.evaluate({ check: leaf, platformId })
        case UpgradeCheckKind.CONNECTIONS:
            return () => connectionsCheck.evaluate({ check: leaf, platformId, log })
        case UpgradeCheckKind.ROWS:
            return () => rowsCheck.evaluate({ check: leaf, platformId })
        case UpgradeCheckKind.INFRA:
            return () => infraCheck.evaluate({ check: leaf })
    }
}

function allOf({ children }: { children: NodeResult[] }): NodeResult {
    if (children.some((child) => child.status === UpgradeCheckStatus.PASS)) {
        return { status: UpgradeCheckStatus.PASS, findings: [] }
    }
    return { status: worstOf({ children }), findings: children.flatMap((child) => child.findings) }
}

function anyOf({ children }: { children: NodeResult[] }): NodeResult {
    const status = children.some((child) => child.status === UpgradeCheckStatus.AFFECTED) ? UpgradeCheckStatus.AFFECTED : worstOf({ children })
    return { status, findings: children.flatMap((child) => child.findings) }
}

function worstOf({ children }: { children: NodeResult[] }): UpgradeCheckStatus {
    const order = [UpgradeCheckStatus.ERROR, UpgradeCheckStatus.UNSUPPORTED, UpgradeCheckStatus.AFFECTED]
    return order.find((status) => children.some((child) => child.status === status)) ?? UpgradeCheckStatus.PASS
}

function unsupported({ checkId, context }: { checkId: string, context: EvaluationContext }): NodeResult {
    return {
        status: UpgradeCheckStatus.UNSUPPORTED,
        findings: [finding({ checkId, context, level: UpgradeFindingLevel.UNSUPPORTED, subject: {}, detail: `This version cannot run this check. Activepieces ${context.breakingChange.release} or later can.` })],
    }
}

function finding({ checkId, context, level, subject, detail }: { checkId: string, context: EvaluationContext, level: UpgradeFindingLevel, subject: UpgradeFindingSubject, detail: string }): UpgradeFinding {
    return {
        itemId: context.breakingChange.id,
        checkId,
        ...(context.breakingChange.impact === undefined ? {} : { impact: context.breakingChange.impact }),
        level,
        subject,
        detail,
    }
}

function messageOf({ error }: { error: unknown }): string {
    const message = error instanceof Error ? error.message : String(error)
    return message.slice(0, MAX_ERROR_LENGTH)
}

function isKnownComposite({ composite }: { composite: Record<string, unknown> }): boolean {
    const knownFields = Object.keys(composite).every((field) => COMPOSITE_FIELDS.includes(field))
    const knownVersion = composite.schemaVersion === undefined || composite.schemaVersion === UPGRADE_CHECK_SCHEMA_VERSION
    return knownFields && knownVersion && Array.isArray(composite.checks) && composite.checks.length > 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const ROOT_CHECK_ID = 'check'
const COMPOSITE_FIELDS = ['kind', 'schemaVersion', 'checks']
const MAX_ERROR_LENGTH = 500

type EvaluatedBreakingChange = {
    id: string
    release: string
    impact?: BreakingChangeImpact
    check: unknown
}

type EvaluationContext = {
    platformId: string
    breakingChange: EvaluatedBreakingChange
    log: FastifyBaseLogger
}

type NodeResult = {
    status: UpgradeCheckStatus
    findings: UpgradeFinding[]
}
