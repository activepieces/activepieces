import { AgentBrowserApproval, AgentBrowserPolicy, AgentOutputField, AgentTool, browserSessionUtils } from '@activepieces/core-execution'
import { AgentToolType } from '@activepieces/core-piece-types'
import { AIProviderName, ApId, BaseModelSchema, Nullable, OptionalArrayFromQuery } from '@activepieces/core-utils'
import { z } from 'zod'
import { formErrors } from '../../form-errors'
import { ColorName } from '../../management/project/project'
import { BrowserIdleTimeoutMinutes, BrowserMaxDurationMinutes } from './browser-connection'

const MAX_AGENT_TEXT_LENGTH = 51_200
const MAX_AGENT_TOOLS = 100
const MAX_AGENT_OUTPUT_FIELDS = 50
const MAX_AGENT_STEP_BUDGET = 1_000
const MAX_AGENT_SHARED_MEMBERS = 200
const MAX_AGENT_PAGE_SIZE = 100
const MAX_AGENT_SEARCH_LENGTH = 200
const MAX_AGENT_NAME_LENGTH = 200
const MAX_AGENT_DESCRIPTION_LENGTH = 2_000
const MAX_AGENT_CONFIG_BYTES = 128_000
const DEFAULT_AGENT_MAX_STEPS = 20

const MAX_AGENT_TURN_WALL_CLOCK_MS = 2 * 60 * 60 * 1_000

enum AgentAbortReason {
    USER_CANCEL = 'user_cancel',
    PREEMPTED = 'preempted',
    CONVERSATION_DELETED = 'conversation_deleted',
    WALL_CLOCK = 'wall_clock',
}

const AgentAbortReasonSchema = z.enum(AgentAbortReason)

enum AgentVisibility {
    PROJECT = 'PROJECT',
    RESTRICTED = 'RESTRICTED',
}

enum AgentIcon {
    BOT = 'bot',
    SPARKLES = 'sparkles',
    MESSAGE = 'message-square',
    USERS = 'users',
    BOOK = 'book-open',
    CHART = 'chart-line',
    CALENDAR = 'calendar',
    MAIL = 'mail',
    GLOBE = 'globe',
    FILE = 'file-text',
    SEARCH = 'search',
    ZAP = 'zap',
}

const AGENT_BROWSER_LIMITS = {
    allowedSitesMax: 20,
    siteMaxLength: 253,
    startUrlMaxLength: 2_048,
    handOffWaitMinutes: { min: 1, max: 15, default: 10 },
} as const

const AgentBrowserConfig = z.object({
    enabled: z.boolean(),
    allowedSites: z.array(
        z.string().trim().toLowerCase().max(AGENT_BROWSER_LIMITS.siteMaxLength, formErrors.browserInvalidSite).refine(isBareHost, formErrors.browserInvalidSite),
    ).max(AGENT_BROWSER_LIMITS.allowedSitesMax, formErrors.browserTooManySites).default([]),
    approval: z.enum(AgentBrowserApproval).default(AgentBrowserApproval.BEFORE_SUBMIT),
    handOff: z.object({
        allowed: z.boolean(),
        waitMinutes: z.number({ error: formErrors.browserHandOffWaitRange })
            .int(formErrors.browserHandOffWaitRange)
            .min(AGENT_BROWSER_LIMITS.handOffWaitMinutes.min, formErrors.browserHandOffWaitRange)
            .max(AGENT_BROWSER_LIMITS.handOffWaitMinutes.max, formErrors.browserHandOffWaitRange),
    }).default({ allowed: true, waitMinutes: AGENT_BROWSER_LIMITS.handOffWaitMinutes.default }),
    startUrl: z.string().trim().max(AGENT_BROWSER_LIMITS.startUrlMaxLength, formErrors.browserStartUrlInvalid).refine(isHttpUrl, formErrors.browserStartUrlInvalid).nullable().default(null),
    idleTimeoutMinutes: BrowserIdleTimeoutMinutes.nullable().default(null),
    maxDurationMinutes: BrowserMaxDurationMinutes.nullable().default(null),
}).superRefine((config, ctx) => {
    if (config.idleTimeoutMinutes !== null && config.maxDurationMinutes !== null && config.idleTimeoutMinutes > config.maxDurationMinutes) {
        ctx.addIssue({ code: 'custom', message: formErrors.browserIdleExceedsMax, path: ['idleTimeoutMinutes'] })
    }
    if (config.startUrl !== null && config.allowedSites.length > 0 && isHttpUrl(config.startUrl) && !browserSessionUtils.isHostAllowed({ url: config.startUrl, allowedDomains: config.allowedSites })) {
        ctx.addIssue({ code: 'custom', message: formErrors.browserStartUrlNotAllowed, path: ['startUrl'] })
    }
})

const AgentConfig = z.object({
    instructions: z.string().max(MAX_AGENT_TEXT_LENGTH),
    provider: Nullable(z.enum(AIProviderName)),
    providerConfigId: Nullable(ApId),
    modelName: Nullable(z.string().max(MAX_AGENT_NAME_LENGTH)),
    modelTierId: Nullable(ApId),
    maxSteps: z.number().int().positive().max(MAX_AGENT_STEP_BUDGET).default(DEFAULT_AGENT_MAX_STEPS),
    tools: z.array(AgentTool).max(MAX_AGENT_TOOLS).default([]),
    structuredOutput: z.array(AgentOutputField).max(MAX_AGENT_OUTPUT_FIELDS).default([]),
    browser: z.union([z.boolean(), AgentBrowserConfig]).optional(),
}).superRefine((config, ctx) => {
    if (JSON.stringify(config).length > MAX_AGENT_CONFIG_BYTES) {
        ctx.addIssue({ code: 'custom', message: formErrors.agentConfigTooLarge })
    }
})

const Agent = z.object({
    ...BaseModelSchema,
    projectId: ApId,
    ownerId: ApId,
    externalId: z.string(),
    folderId: Nullable(ApId),
    displayName: z.string(),
    description: Nullable(z.string()),
    icon: z.enum(AgentIcon),
    color: z.enum(ColorName),
    visibility: z.enum(AgentVisibility),
    sharedWithUserIds: z.array(ApId),
    draft: AgentConfig,
    published: Nullable(AgentConfig),
})

const AgentUsage = z.object({
    total: z.number().int().nonnegative(),
    names: z.array(z.string()),
    flows: z.array(z.object({ id: z.string(), displayName: z.string() })),
})

const AgentWithUsage = Agent.extend({
    publishedFlowsUsingAgent: AgentUsage.optional(),
})

const AgentSummary = Agent.omit({ draft: true, published: true }).extend({
    isPublished: z.boolean(),
    toolCount: z.number(),
    toolPieceNames: z.array(z.string()),
    toolTypes: z.array(z.enum(AgentToolType)),
    projectDisplayName: z.string(),
    projectIsPrivate: z.boolean(),
})

const CreateAgentRequest = z.object({
    projectId: ApId,
    displayName: z.string().min(1, formErrors.required),
    description: Nullable(z.string()),
    icon: z.enum(AgentIcon),
    color: z.enum(ColorName),
    visibility: z.enum(AgentVisibility).optional(),
    sharedWithUserIds: z.array(ApId).max(MAX_AGENT_SHARED_MEMBERS).optional(),
    folderId: Nullable(ApId),
    draft: AgentConfig,
})

const UpdateAgentRequest = CreateAgentRequest.omit({ projectId: true }).partial().extend({
    goLive: z.boolean().optional(),
})

const GetAgentRequest = z.object({
    includeUsage: z.coerce.boolean().optional(),
})

enum AgentListSort {
    UPDATED = 'updated',
    CREATED = 'created',
    NAME = 'name',
}

const MoveAgentRequest = z.object({
    projectId: ApId,
})

enum AgentMoveLossKind {
    CONNECTION = 'connection',
    FLOW = 'flow',
    KNOWLEDGE = 'knowledge',
}

const AgentMoveLoss = z.object({
    kind: z.enum(AgentMoveLossKind),
    label: z.string(),
})

const AgentMovePreview = z.object({
    blockedByPublishedFlows: AgentUsage,
    mayCreateAgentsThere: z.boolean(),
    toolsThatStopWorking: z.array(AgentMoveLoss),
    membersLosingAccess: z.number().int().nonnegative(),
})

const ListAgentsRequest = z.object({
    projectId: z.optional(ApId),
    search: z.optional(z.string().max(MAX_AGENT_SEARCH_LENGTH)),
    sort: z.optional(z.enum(AgentListSort)),
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(MAX_AGENT_PAGE_SIZE).optional(),
    connectionExternalIds: OptionalArrayFromQuery(z.string()),
})

const ListAgentRunsRequest = z.object({
    projectId: ApId,
    agentId: ApId,
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(MAX_AGENT_PAGE_SIZE).optional(),
})

const agentUtils = {
    isPublishable: (config: AgentConfig): boolean => (config.instructions ?? '').trim().length > 0,
}

function toConfig(browser: BrowserSetting): BrowserConfig {
    if (typeof browser === 'object') {
        return browser
    }
    return AgentBrowserConfig.parse({ enabled: browser === true })
}

function resolve(browser: BrowserSetting): BrowserConfig | null {
    const config = toConfig(browser)
    return config.enabled ? config : null
}

function policyOf(config: BrowserConfig): AgentBrowserPolicy {
    return {
        approval: config.approval,
        handOff: config.handOff,
        startUrl: config.startUrl,
        idleTimeoutMinutes: config.idleTimeoutMinutes,
        maxDurationMinutes: config.maxDurationMinutes,
    }
}

function intersectSites({ agentSites, stepSites }: { agentSites: readonly string[], stepSites: readonly string[] }): string[] | null {
    if (agentSites.length === 0 || stepSites.length === 0) {
        return [...agentSites, ...stepSites]
    }
    const shared = agentSites.flatMap((agentSite) => stepSites.flatMap((stepSite) => {
        if (hostCovers({ parent: agentSite, child: stepSite })) {
            return [stepSite]
        }
        return hostCovers({ parent: stepSite, child: agentSite }) ? [agentSite] : []
    }))
    return shared.length === 0 ? null : [...new Set(shared)]
}

function hostCovers({ parent, child }: { parent: string, child: string }): boolean {
    return child === parent || child.endsWith(`.${parent}`)
}

function isBareHost(site: string): boolean {
    return browserSessionUtils.normalizeAllowedSites({ sites: [site] })[0] === site
}

function isHttpUrl(value: string): boolean {
    try {
        const url = new URL(value)
        return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0
    }
    catch {
        return false
    }
}

const agentBrowserUtils = {
    resolve,
    toConfig,
    policyOf,
    intersectSites,
}

export {
    AGENT_BROWSER_LIMITS,
    AgentBrowserConfig,
    agentBrowserUtils,
    AgentListSort,
    AgentMoveLoss,
    AgentMoveLossKind,
    AgentMovePreview,
    MoveAgentRequest,
    MAX_AGENT_SEARCH_LENGTH,
    Agent,
    AgentUsage,
    AgentWithUsage,
    GetAgentRequest,
    AgentSummary,
    agentUtils,
    AgentConfig,
    AgentAbortReason,
    AgentAbortReasonSchema,
    AgentIcon,
    AgentVisibility,
    CreateAgentRequest,
    DEFAULT_AGENT_MAX_STEPS,
    MAX_AGENT_TURN_WALL_CLOCK_MS,
    ListAgentRunsRequest,
    ListAgentsRequest,
    MAX_AGENT_OUTPUT_FIELDS,
    MAX_AGENT_CONFIG_BYTES,
    MAX_AGENT_DESCRIPTION_LENGTH,
    MAX_AGENT_NAME_LENGTH,
    MAX_AGENT_PAGE_SIZE,
    MAX_AGENT_SHARED_MEMBERS,
    MAX_AGENT_STEP_BUDGET,
    MAX_AGENT_TEXT_LENGTH,
    MAX_AGENT_TOOLS,
    UpdateAgentRequest,
}

export type Agent = z.infer<typeof Agent>
export type AgentSummary = z.infer<typeof AgentSummary>
export type AgentUsage = z.infer<typeof AgentUsage>
export type AgentWithUsage = z.infer<typeof AgentWithUsage>
export type GetAgentRequest = z.infer<typeof GetAgentRequest>
export type AgentConfig = z.infer<typeof AgentConfig>
export type AgentBrowserConfig = BrowserConfig
type BrowserConfig = z.infer<typeof AgentBrowserConfig>
type BrowserSetting = z.infer<typeof AgentConfig>['browser']
export type CreateAgentRequest = z.infer<typeof CreateAgentRequest>
export type AgentMoveLoss = z.infer<typeof AgentMoveLoss>
export type AgentMovePreview = z.infer<typeof AgentMovePreview>
export type ListAgentRunsRequest = z.infer<typeof ListAgentRunsRequest>
export type ListAgentsRequest = z.infer<typeof ListAgentsRequest>
export type MoveAgentRequest = z.infer<typeof MoveAgentRequest>
export type UpdateAgentRequest = z.infer<typeof UpdateAgentRequest>
