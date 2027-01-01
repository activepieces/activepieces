import { z } from 'zod'
import { DataSensitivity, ShieldAction, ShieldCheck, ShieldEvaluation, ShieldHit, ShieldMode, ShieldRule, ShieldStage } from './shield-types'

function eventsOf({ evaluation, contentHash, eventSource, projectId, conversationId, toolName }: EventsOfParams): ShieldEventInput[] {
    return evaluation.hits.map((hit) => ({
        projectId,
        conversationId,
        toolName,
        eventSource,
        stage: hit.stage,
        check: hit.check,
        ruleId: hit.ruleId,
        ruleName: hit.ruleName,
        action: hit.action,
        mode: hit.mode,
        enforced: hit.mode === ShieldMode.ENFORCE,
        score: hit.score,
        labels: hit.labels,
        sensitivity: hit.sensitivity,
        detection: hit.source,
        contentHash,
    }))
}

export const shieldEvents = { eventsOf }

export const ShieldPolicy = z.object({
    rules: z.array(ShieldRule),
    isDefault: z.boolean(),
    updated: z.string().nullable(),
})

export const SaveShieldPolicyRequest = z.object({
    rules: z.array(ShieldRule).max(100),
})

export const TestShieldRequest = z.object({
    stage: z.enum(ShieldStage),
    text: z.string().max(50_000),
    rules: z.array(ShieldRule).max(100).optional(),
    toolCall: z.object({
        toolName: z.string().min(1),
        isWrite: z.boolean(),
        input: z.unknown(),
    }).optional(),
})

export const TestShieldResponse = z.object({
    evaluation: ShieldEvaluation,
    tokenizedText: z.string(),
    modelChecked: z.boolean(),
    modelError: z.string().nullable(),
})

export const ShieldEventSource = z.enum(['AGENT', 'TEST'])

export const ShieldEvent = z.object({
    id: z.string(),
    created: z.string(),
    platformId: z.string(),
    projectId: z.string().nullable(),
    conversationId: z.string().nullable(),
    toolName: z.string().nullable(),
    eventSource: ShieldEventSource,
    stage: z.enum(ShieldStage),
    check: z.enum(ShieldCheck),
    ruleId: z.string(),
    ruleName: z.string(),
    action: z.enum(ShieldAction),
    mode: z.enum(ShieldMode),
    enforced: z.boolean(),
    score: z.number(),
    labels: z.array(z.string()),
    sensitivity: z.enum(DataSensitivity).nullable(),
    detection: ShieldHit.shape.source,
})

export const ShieldEventInput = ShieldEvent.omit({ id: true, created: true, platformId: true }).extend({ contentHash: z.string() })

export const ListShieldEventsRequest = z.object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    cursor: z.string().optional(),
    stage: z.enum(ShieldStage).optional(),
    check: z.enum(ShieldCheck).optional(),
    projectId: z.string().min(1).optional(),
})

export const ShieldEventsPage = z.object({
    data: z.array(ShieldEvent),
    next: z.string().nullable(),
    previous: z.string().nullable(),
})

export type ShieldPolicy = z.infer<typeof ShieldPolicy>
export type SaveShieldPolicyRequest = z.infer<typeof SaveShieldPolicyRequest>
export type TestShieldRequest = z.infer<typeof TestShieldRequest>
export type TestShieldResponse = z.infer<typeof TestShieldResponse>
export type ShieldEventSource = z.infer<typeof ShieldEventSource>
export type ShieldEvent = z.infer<typeof ShieldEvent>
export type ShieldEventInput = z.infer<typeof ShieldEventInput>
export type ListShieldEventsRequest = z.infer<typeof ListShieldEventsRequest>
export type ShieldEventsPage = z.infer<typeof ShieldEventsPage>
type EventsOfParams = {
    evaluation: ShieldEvaluation
    contentHash: string
    eventSource: ShieldEventSource
    projectId: string | null
    conversationId: string | null
    toolName: string | null
}
