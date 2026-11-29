import { ApId, BaseModelSchema, DateOrString, formErrors, Nullable } from '@activepieces/core-utils'
import { z } from 'zod'
import { FederatedAuthnProviderConfig, FederatedAuthnProviderConfigWithoutSensitiveData } from '../../core/federated-authn'
import { SsoDomainVerification } from './sso-domain-verification'

export const PlatformUsage = z.object({
    creditsUsed: z.number(),
    creditsRemaining: Nullable(z.number()),
    creditsNextResetAt: Nullable(z.string()),
    appSumoAiCreditsUsed: Nullable(z.number()),
    appSumoAiCreditsRemaining: Nullable(z.number()),
    activeFlows: z.number(),
    teamProjects: z.number(),
    users: z.number(),
    activeUsers: z.number(),
    invitedSeats: z.number(),
})

export type PlatformUsage = z.infer<typeof PlatformUsage>

export enum PlanName {
    FREE = 'free',
    PLUS = 'plus',
    PLUS_ANNUAL = 'plus_annual',
    PLUS_CHAT = 'plus_chat',
    TEAM = 'team',
    TEAM_ANNUAL = 'team_annual',
    ENTERPRISE = 'enterprise',
    APPSUMO = 'appsumo',
    FREE_LEGACY = 'free_legacy',
    SELF_SERVE_TRIAL = 'self_serve_trial',
}

export enum AiCreditsAutoTopUpState {
    ENABLED = 'enabled',
    DISABLED = 'disabled',
}

export enum ConsumableFeatureId {
    AP_CREDITS = 'apCredits',
    APP_SUMO_AI_CREDITS = 'appSumoAiCredits',
}

export enum UnconsumableFeatureId {
    TEAM_PROJECTS_LIMIT = 'teamProjectsLimit',
    USERS_LIMIT = 'usersLimit',
    ACTIVE_FLOWS_LIMIT = 'activeFlowsLimit',
    TABLES_LIMIT = 'tablesLimit',
    RECORDS_PER_TABLE_LIMIT = 'recordsPerTableLimit',
}

export enum RewardFeatureId {
    REWARDED_INVITES = 'rewarded_invites_count',
}

export enum FeatureFlagId {
    BILLING_ENFORCED = 'billingEnforced',
    TABLES_ENABLED = 'tablesEnabled',
    EVENT_STREAMING_ENABLED = 'eventStreamingEnabled',
    ENVIRONMENTS_ENABLED = 'environmentsEnabled',
    ANALYTICS_ENABLED = 'analyticsEnabled',
    SHOW_POWERED_BY = 'showPoweredBy',
    AUDIT_LOG_ENABLED = 'auditLogEnabled',
    EMBEDDING_ENABLED = 'embeddingEnabled',
    AI_PROVIDERS_ENABLED = 'aiProvidersEnabled',
    CHAT_ENABLED = 'chatEnabled',
    AGENTS_ENABLED = 'agentsEnabled',
    WORKER_GROUPS_ENABLED = 'workerGroupsEnabled',
    MANAGE_PIECES_ENABLED = 'managePiecesEnabled',
    CUSTOM_PIECES_ENABLED = 'customPiecesEnabled',
    MANAGE_TEMPLATES_ENABLED = 'manageTemplatesEnabled',
    CUSTOM_APPEARANCE_ENABLED = 'customAppearanceEnabled',
    PROJECT_ROLES_ENABLED = 'projectRolesEnabled',
    GLOBAL_CONNECTIONS_ENABLED = 'globalConnectionsEnabled',
    CUSTOM_ROLES_ENABLED = 'customRolesEnabled',
    API_KEYS_ENABLED = 'apiKeysEnabled',
    SSO_ENABLED = 'ssoEnabled',
    SECRET_MANAGERS_ENABLED = 'secretManagersEnabled',
    SCIM_ENABLED = 'scimEnabled',
    MULTIPLE_EMAIL_DOMAINS_ENABLED = 'multipleEmailDomainsEnabled',
}

export type FeatureId = ConsumableFeatureId | UnconsumableFeatureId | FeatureFlagId

export function isConsumableFeatureId(value: string): value is ConsumableFeatureId {
    return Object.values<string>(ConsumableFeatureId).includes(value)
}

const FREE_PLAN_CONCURRENT_JOBS_LIMIT = 5
const PLUS_PLAN_CONCURRENT_JOBS_LIMIT = 10
const TEAM_PLAN_CONCURRENT_JOBS_LIMIT = 20
const ENTERPRISE_PLAN_CONCURRENT_JOBS_LIMIT = 30

export function getConcurrentJobsLimitForCloudPlan(planName: string | null | undefined): number {
    switch (planName ?? PlanName.FREE) {
        case PlanName.FREE:
            return FREE_PLAN_CONCURRENT_JOBS_LIMIT
        case PlanName.APPSUMO:
        case PlanName.FREE_LEGACY:
        case PlanName.PLUS:
        case PlanName.PLUS_ANNUAL:
        case PlanName.PLUS_CHAT:
            return PLUS_PLAN_CONCURRENT_JOBS_LIMIT
        case PlanName.TEAM:
        case PlanName.TEAM_ANNUAL:
            return TEAM_PLAN_CONCURRENT_JOBS_LIMIT
        default:
            return ENTERPRISE_PLAN_CONCURRENT_JOBS_LIMIT
    }
}


export const PlatformPlan = z.object({
    ...BaseModelSchema,
    plan: Nullable(z.string()),
    platformId: z.string(),
    includedCredits: z.number(),

    tablesEnabled: z.boolean(),
    eventStreamingEnabled: z.boolean(),

    environmentsEnabled: z.boolean(),
    analyticsEnabled: z.boolean(),
    showPoweredBy: z.boolean(),
    auditLogEnabled: z.boolean(),
    embeddingEnabled: z.boolean(),
    aiProvidersEnabled: z.boolean(),
    chatEnabled: z.boolean(),
    agentsEnabled: z.boolean(),
    workerGroupsEnabled: z.boolean(),
    managePiecesEnabled: z.boolean(),
    customPiecesEnabled: z.boolean(),
    manageTemplatesEnabled: z.boolean(),
    customAppearanceEnabled: z.boolean(),
    billedTeamProjectsLimit: Nullable(z.number()),
    usersLimit: Nullable(z.number()),
    scheduledUsersLimit: Nullable(z.number()),
    projectRolesEnabled: z.boolean(),
    globalConnectionsEnabled: z.boolean(),
    customRolesEnabled: z.boolean(),
    apiKeysEnabled: z.boolean(),
    ssoEnabled: z.boolean(),
    secretManagersEnabled: z.boolean(),
    scimEnabled: z.boolean(),
    multipleEmailDomainsEnabled: z.boolean(),
    licenseKey: Nullable(z.string()),
    licenseExpiresAt: Nullable(DateOrString),

    projectsLimit: Nullable(z.number()),
    activeFlowsLimit: Nullable(z.number()),
    tablesLimit: Nullable(z.number()),
    recordsPerTableLimit: Nullable(z.number()),

    /** @deprecated use workerGroupId instead — will be removed in 0.83.0 */
    dedicatedWorkers: Nullable(z.object({
        trustedEnvironment: z.boolean(),
    })),
    /** @deprecated use workerGroupId instead — will be removed in 0.83.0 */
    canary: z.boolean(),
    /** @deprecated custom domains have been removed; column kept for backwards compatibility with existing DBs */
    customDomainsEnabled: z.boolean(),
    workerGroupId: Nullable(z.string()),
})
export type PlatformPlan = z.infer<typeof PlatformPlan>

export const PlatformPlanLimits = PlatformPlan.omit({ id: true, platformId: true, created: true, updated: true })
export type PlatformPlanLimits = z.infer<typeof PlatformPlanLimits>
export type PlatformPlanWithOnlyLimits = PlatformPlanLimits

export const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/

export const ThemeHexColor = z.string().regex(HEX_COLOR_PATTERN, formErrors.invalidHexColor)

export const PlatformThemeColors = z.object({
    avatar: ThemeHexColor.optional(),
    'blue-link': ThemeHexColor.optional(),
    danger: ThemeHexColor.optional(),
    selection: ThemeHexColor.optional(),
    primary: z.object({
        dark: ThemeHexColor.optional(),
        light: ThemeHexColor.optional(),
        medium: ThemeHexColor.optional(),
    }).optional(),
    warn: z.object({
        default: ThemeHexColor.optional(),
        light: ThemeHexColor.optional(),
        dark: ThemeHexColor.optional(),
    }).optional(),
    success: z.object({
        default: ThemeHexColor.optional(),
        light: ThemeHexColor.optional(),
    }).optional(),
    status: z.object({
        danger: ThemeHexColor.optional(),
        warning: ThemeHexColor.optional(),
        success: ThemeHexColor.optional(),
    }).optional(),
})
export type PlatformThemeColors = z.infer<typeof PlatformThemeColors>

export const PIECE_SELECTOR_BUILTIN_TABS = ['EXPLORE', 'APPS', 'UTILITY', 'AI_AND_AGENTS', 'APPROVALS'] as const

export const PieceSelectorTabSection = z.object({
    id: z.string(),
    title: z.string().min(1).max(40),
    pieceNames: z.array(z.string()),
})
export type PieceSelectorTabSection = z.infer<typeof PieceSelectorTabSection>

export const PieceSelectorTabConfig = z.object({
    id: z.string(),
    kind: z.enum(['BUILTIN', 'CUSTOM']),
    builtinTab: z.enum(PIECE_SELECTOR_BUILTIN_TABS).optional(),
    title: z.string().max(40).optional(),
    icon: z.string().optional(),
    hidden: z.boolean(),
    pieceNames: z.array(z.string()).optional(),
    sections: z.array(PieceSelectorTabSection).optional(),
}).refine(
    (tab) => tab.kind !== 'CUSTOM' || (tab.title?.trim().length ?? 0) > 0,
    { message: 'Custom tabs must have a name', path: ['title'] },
)
export type PieceSelectorTabConfig = z.infer<typeof PieceSelectorTabConfig>

export const PieceSelectorConfig = z.object({
    tabs: z.array(PieceSelectorTabConfig),
})
export type PieceSelectorConfig = z.infer<typeof PieceSelectorConfig>

export const Platform = z.object({
    ...BaseModelSchema,
    ownerId: ApId,
    name: z.string(),
    primaryColor: z.string(),
    themeColors: Nullable(PlatformThemeColors),
    logoIconUrl: z.string(),
    fullLogoUrl: z.string(),
    favIconUrl: z.string(),
    cloudAuthEnabled: z.boolean(),
    googleAuthEnabled: z.boolean(),
    enforceAllowedAuthDomains: z.boolean(),
    allowedAuthDomains: z.array(z.string()),
    allowedEmbedOrigins: z.array(z.string()),
    ssoDomain: Nullable(z.string()),
    ssoDomainVerification: Nullable(SsoDomainVerification),
    federatedAuthProviders: FederatedAuthnProviderConfig,
    emailAuthEnabled: z.boolean(),
    autoCreatePersonalProjects: z.boolean(),
    pinnedPieces: z.array(z.string()),
    pieceSelectorConfig: Nullable(PieceSelectorConfig),
    auditLogRetentionDays: Nullable(z.number().int()),
})
export type Platform = z.infer<typeof Platform>
export type PlatformWithoutFederatedAuth = Omit<Platform, 'federatedAuthProviders'>

export const SelfServeTrialDates = z.object({
    startedAt: z.string(),
    endsAt: z.string(),
})
export type SelfServeTrialDates = z.infer<typeof SelfServeTrialDates>

export enum SelfServeTrialState {
    ELIGIBLE = 'eligible',
    INELIGIBLE = 'ineligible',
    ACTIVE = 'active',
    ENDED = 'ended',
}

export const StartedSelfServeTrial = z.object({
    state: z.enum([SelfServeTrialState.ACTIVE, SelfServeTrialState.ENDED]),
    startedAt: z.string(),
    endsAt: z.string(),
    seatGraceEndsAt: z.string().nullable(),
})
export type StartedSelfServeTrial = z.infer<typeof StartedSelfServeTrial>

export const NotStartedSelfServeTrial = z.object({
    state: z.enum([SelfServeTrialState.ELIGIBLE, SelfServeTrialState.INELIGIBLE]),
    startedAt: z.null(),
    endsAt: z.null(),
    seatGraceEndsAt: z.null(),
})
export type NotStartedSelfServeTrial = z.infer<typeof NotStartedSelfServeTrial>

export const SelfServeTrialInfo = z.discriminatedUnion('state', [StartedSelfServeTrial, NotStartedSelfServeTrial])
export type SelfServeTrialInfo = z.infer<typeof SelfServeTrialInfo>

export const PlatformWithoutSensitiveData = z.object({
    federatedAuthProviders: Nullable(FederatedAuthnProviderConfigWithoutSensitiveData),
    plan: PlatformPlanLimits,
    usage: PlatformUsage.optional(),
    billingEnforced: z.boolean().optional(),
    selfServeTrial: StartedSelfServeTrial.optional(),
    id: z.string(),
    created: DateOrString,
    updated: DateOrString,
    ownerId: ApId,
    name: z.string(),
    primaryColor: z.string(),
    themeColors: Nullable(PlatformThemeColors),
    logoIconUrl: z.string(),
    fullLogoUrl: z.string(),
    favIconUrl: z.string(),
    cloudAuthEnabled: z.boolean(),
    googleAuthEnabled: z.boolean(),
    enforceAllowedAuthDomains: z.boolean(),
    allowedAuthDomains: z.array(z.string()),
    allowedEmbedOrigins: z.array(z.string()),
    ssoDomain: Nullable(z.string()),
    ssoDomainVerification: Nullable(SsoDomainVerification),
    emailAuthEnabled: z.boolean(),
    autoCreatePersonalProjects: z.boolean(),
    pinnedPieces: z.array(z.string()),
    pieceSelectorConfig: Nullable(PieceSelectorConfig),
    auditLogRetentionDays: Nullable(z.number().int()),
})
export type PlatformWithoutSensitiveData = z.infer<typeof PlatformWithoutSensitiveData>

export const PlatformResponse = PlatformWithoutSensitiveData.extend({
    defaultProjectIds: z.array(z.string()),
})
export type PlatformResponse = z.infer<typeof PlatformResponse>

export const AutoTopUpConfig = z.object({
    featureId: z.enum(ConsumableFeatureId),
    enabled: z.boolean(),
    threshold: z.number(),
    quantity: z.number(),
    maxMonthlyTopUps: Nullable(z.number()),
})
export type AutoTopUpConfig = z.infer<typeof AutoTopUpConfig>

const BillableFeatureShape = {
    pricePerUnit: z.number(),
    billingUnits: z.number(),
    interval: Nullable(z.string()),
}

const ConsumableBillableFeatureShape = {
    ...BillableFeatureShape,
    autoTopUp: Nullable(AutoTopUpConfig),
}

export const CreditsBillableFeature = z.object({
    featureId: z.literal(ConsumableFeatureId.AP_CREDITS),
    ...ConsumableBillableFeatureShape,
})
export type CreditsBillableFeature = z.infer<typeof CreditsBillableFeature>

export const AppSumoCreditsBillableFeature = z.object({
    featureId: z.literal(ConsumableFeatureId.APP_SUMO_AI_CREDITS),
    ...ConsumableBillableFeatureShape,
})
export type AppSumoCreditsBillableFeature = z.infer<typeof AppSumoCreditsBillableFeature>

export const SeatsBillableFeature = z.object({
    featureId: z.literal(UnconsumableFeatureId.USERS_LIMIT),
    ...BillableFeatureShape,
})
export type SeatsBillableFeature = z.infer<typeof SeatsBillableFeature>

export type ConsumableBillableFeature = CreditsBillableFeature | AppSumoCreditsBillableFeature

export const ProjectCreditUsage = z.object({
    projectId: z.string(),
    projectName: z.string(),
    creditsUsed: z.number(),
    aiCreditsUsed: z.number(),
})
export type ProjectCreditUsage = z.infer<typeof ProjectCreditUsage>

export const PlatformBillingInformation = z.object({
    plan: PlatformPlan,
    usage: PlatformUsage,
    creditsResetInterval: Nullable(z.string()),
    planInterval: Nullable(z.string()),
    autumnPlanName: Nullable(z.string()),
    scheduledPlanName: Nullable(z.string()),
    nextBillingDate: z.string(),
    nextBillingAmount: z.number(),
    cancelAt: Nullable(z.string()),
    trialEndsAt: Nullable(z.string()),
    creditsFeature: Nullable(CreditsBillableFeature),
    appSumoCreditsFeature: Nullable(AppSumoCreditsBillableFeature),
    seatsFeature: Nullable(SeatsBillableFeature),
    hasPaymentMethod: z.boolean(),
    billingEnforced: z.boolean(),
    billingUnavailable: z.boolean(),
    includedSeats: Nullable(z.number()),
    additionalSeats: Nullable(z.number()),
    selfServeTrial: SelfServeTrialInfo,
    rewardedInvitesLeft: Nullable(z.number()),
})
export type PlatformBillingInformation = z.infer<typeof PlatformBillingInformation>
