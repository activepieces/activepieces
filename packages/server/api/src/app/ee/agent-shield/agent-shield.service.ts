import { ListShieldEventsRequest, shieldEngine, ShieldEvent, ShieldEventInput, shieldEvents, ShieldEventsPage, ShieldPolicy, shieldPolicy, ShieldRule, shieldVault, TestShieldRequest, TestShieldResponse } from '@activepieces/core-guardrails'
import { ActivepiecesAiBilling, ActivepiecesAiConsumerSource, AiUsageEnvironment, AiUsageOrigin, apId, isNil, tryCatch } from '@activepieces/core-utils'
import { agentShield } from '@activepieces/server-utils'
import { LanguageModel } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { buildPaginator } from '../../helper/pagination/build-paginator'
import { paginationHelper } from '../../helper/pagination/pagination-utils'
import { agentHelpers } from '../agent/agent-helpers'
import { ShieldEventEntity, ShieldEventSchema } from './shield-event.entity'
import { ShieldPolicyEntity } from './shield-policy.entity'

const policyRepo = repoFactory(ShieldPolicyEntity)
const eventRepo = repoFactory(ShieldEventEntity)

export const agentShieldService = (log: FastifyBaseLogger) => ({
    async getPolicy({ platformId }: { platformId: string }): Promise<ShieldPolicy> {
        const stored = await policyRepo().findOneBy({ platformId })
        if (isNil(stored)) {
            return { rules: shieldPolicy.recommended(), isDefault: true, updated: null }
        }
        return { rules: storedRules({ rules: stored.rules, platformId, log }), isDefault: false, updated: new Date(stored.updated).toISOString() }
    },

    async getRules({ platformId }: { platformId: string }): Promise<ShieldRule[]> {
        const policy = await this.getPolicy({ platformId })
        return policy.rules
    },

    async savePolicy({ platformId, rules }: { platformId: string, rules: ShieldRule[] }): Promise<ShieldPolicy> {
        const existing = await policyRepo().findOneBy({ platformId })
        await policyRepo().upsert({ id: existing?.id ?? apId(), platformId, rules }, ['platformId'])
        return this.getPolicy({ platformId })
    },

    async resetPolicy({ platformId }: { platformId: string }): Promise<ShieldPolicy> {
        await policyRepo().delete({ platformId })
        return this.getPolicy({ platformId })
    },

    async test({ platformId, userId, request }: { platformId: string, userId: string, request: TestShieldRequest }): Promise<TestShieldResponse> {
        const rules = request.rules ?? await this.getRules({ platformId })
        const model = await classifierModel({ platformId, userId, rules, request, log })
        const result = await agentShield.evaluate({ rules, stage: request.stage, text: request.text, model, ...(isNil(request.toolCall) ? {} : { toolCall: request.toolCall }) })
        const tokenizedText = shieldVault.create().tokenize({ text: request.text, rules: shieldPolicy.effective({ platformRules: shieldPolicy.modelBoundaryFloor(), projectRules: rules }) }).text
        await this.recordEvents({
            platformId,
            events: shieldEvents.eventsOf({ evaluation: result.evaluation, contentHash: agentShield.contentHash({ text: request.text, platformId }), eventSource: 'TEST', projectId: null, conversationId: null, toolName: request.toolCall?.toolName ?? null }),
        })
        return { evaluation: result.evaluation, tokenizedText, modelChecked: result.modelChecked, modelError: result.modelError }
    },

    async recordEvents({ platformId, events }: { platformId: string, events: ShieldEventInput[] }): Promise<void> {
        if (events.length === 0) {
            return
        }
        const now = new Date().toISOString()
        const { error } = await tryCatch(() => eventRepo().insert(events.map((event) => ({ ...event, id: apId(), created: now, updated: now, platformId }))))
        if (!isNil(error)) {
            log.error({ error, platform: { id: platformId } }, '[agentShieldService#recordEvents] Could not record shield events')
        }
    },

    async listEvents({ platformId, request }: { platformId: string, request: ListShieldEventsRequest }): Promise<ShieldEventsPage> {
        const decodedCursor = paginationHelper.decodeCursor(request.cursor ?? null)
        const paginator = buildPaginator({
            entity: ShieldEventEntity,
            query: {
                limit: request.limit ?? 20,
                order: 'DESC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const query = eventRepo().createQueryBuilder('shield_event').where({ platformId })
        if (!isNil(request.stage)) {
            query.andWhere({ stage: request.stage })
        }
        if (!isNil(request.check)) {
            query.andWhere({ check: request.check })
        }
        if (!isNil(request.projectId)) {
            query.andWhere({ projectId: request.projectId })
        }
        const page = await paginator.paginate(query)
        return paginationHelper.createPage(page.data.map(toEvent), page.cursor)
    },
})

async function classifierModel({ platformId, userId, rules, request, log }: ClassifierModelParams): Promise<LanguageModel | null> {
    const needsModel = shieldEngine.activeRules({ rules, stage: request.stage }).some(shieldEngine.needsModel)
    if (!needsModel) {
        return null
    }
    const { data, error } = await tryCatch(() => agentHelpers.resolvePlatformFastModel({ platformId, billing: shieldBillingOf({ platformId, userId }), log }))
    if (!isNil(error)) {
        log.warn({ error, platform: { id: platformId } }, '[agentShieldService#classifierModel] No model available for Agent Shield checks')
        return null
    }
    return data
}

function shieldBillingOf({ platformId, userId }: { platformId: string, userId: string }): ActivepiecesAiBilling {
    return {
        source: ActivepiecesAiConsumerSource.CHAT,
        platformId,
        projectId: null,
        conversationId: `${SHIELD_USAGE_CONVERSATION}:${userId}`,
        context: { origin: AiUsageOrigin.CHAT, environment: AiUsageEnvironment.PRODUCTION, userId },
    }
}

function storedRules({ rules, platformId, log }: { rules: unknown, platformId: string, log: FastifyBaseLogger }): ShieldRule[] {
    const entries = Array.isArray(rules) ? rules : []
    const valid = entries.flatMap((rule) => {
        const parsed = ShieldRule.safeParse(rule)
        return parsed.success ? [parsed.data] : []
    })
    if (Array.isArray(rules) && valid.length === entries.length) {
        return valid
    }
    log.error({ platform: { id: platformId }, invalidRuleCount: entries.length - valid.length }, '[agentShieldService#getPolicy] Stored rules failed validation, adding the recommended rules')
    const validIds = new Set(valid.map((rule) => rule.id))
    return [...valid, ...shieldPolicy.recommended().filter((rule) => !validIds.has(rule.id))]
}

function toEvent(row: ShieldEventSchema): ShieldEvent {
    return {
        id: row.id,
        created: new Date(row.created).toISOString(),
        platformId: row.platformId,
        projectId: row.projectId,
        conversationId: row.conversationId,
        toolName: row.toolName,
        eventSource: row.eventSource,
        stage: row.stage,
        check: row.check,
        ruleId: row.ruleId,
        ruleName: row.ruleName,
        action: row.action,
        mode: row.mode,
        enforced: row.enforced,
        score: row.score,
        labels: row.labels,
        sensitivity: row.sensitivity,
        detection: row.detection,
    }
}

const SHIELD_USAGE_CONVERSATION = 'agent-shield'

type ClassifierModelParams = {
    platformId: string
    userId: string
    rules: ShieldRule[]
    request: TestShieldRequest
    log: FastifyBaseLogger
}
