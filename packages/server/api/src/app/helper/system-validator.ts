import { inspect } from 'util'
import { isNil, tryCatchSync } from '@activepieces/core-utils'
import { EnvValidator, envValidators } from '@activepieces/server-utils'
import { ApEdition, ApEnvironment, AUDIT_LOG_RETENTION_MAX_DAYS, AUDIT_LOG_RETENTION_MIN_DAYS, DefaultProjectRole, ExecutionMode, FileLocation, maxBarrierSignalsBounds, NetworkMode, PieceSyncMode } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { DatabaseType } from '../database/database-type'
import { RedisType } from '../database/redis/types'
import { s3Helper } from '../file/s3-helper'
import { encryptUtils } from './encryption'
import { jwtUtils } from './jwt-utils'
import { networkUtils } from './network-utils'
import { auditLogRetentionCeiling } from './retention/audit-log-retention-ceiling'
import { system } from './system/system'
import { AppSystemProp, ContainerType, SystemProp } from './system/system-props'


function auditLogRetentionDaysValidator(value: string | undefined) {
    return isNil(auditLogRetentionCeiling.parse(value)) ? `Value must be a whole number of days from ${AUDIT_LOG_RETENTION_MIN_DAYS} to ${AUDIT_LOG_RETENTION_MAX_DAYS}` : true
}

function positiveFiniteNumberValidator(value: string | undefined) {
    const parsed = isNil(value) ? Number.NaN : Number(value)
    const isValid = Number.isFinite(parsed) && parsed > 0
    return isValid ? true : 'Value must be a finite number greater than zero'
}

function assertMcpUrlHasDistinctHost(): void {
    const mcpUrl = system.get(AppSystemProp.MCP_URL)
    const frontendUrl = system.get(AppSystemProp.FRONTEND_URL)
    if (isNil(mcpUrl) || isNil(frontendUrl)) {
        return
    }
    const parsedMcpUrl = tryCatchSync(() => new URL(mcpUrl))
    const parsedFrontendUrl = tryCatchSync(() => new URL(frontendUrl))
    if (parsedMcpUrl.error || parsedFrontendUrl.error) {
        return
    }
    const sameHost = parsedMcpUrl.data.host.toLowerCase() === parsedFrontendUrl.data.host.toLowerCase()
    const sameBaseUrl = networkUtils.cleanTrailingSlash(mcpUrl) === networkUtils.cleanTrailingSlash(frontendUrl)
    if (sameHost && !sameBaseUrl) {
        throw new Error(JSON.stringify({
            message: 'AP_MCP_URL and AP_FRONTEND_URL share a hostname but are not the same URL, so the server cannot tell requests for one from the other. Give AP_MCP_URL its own hostname, or leave it unset.',
            docUrl: 'https://www.activepieces.com/docs/install/configuration/environment-variables',
        }))
    }
}

function frontendUrlValidator(value: string): true | string {
    const isValid = envValidators.httpUrl(value) === true && !value.includes('?') && !value.includes('#')
    return isValid ? true : 'Value must be an http or https URL without a query or hash'
}

function isSet(prop: SystemProp): boolean {
    return !isNil(system.get(prop))
}

function envNames(props: SystemProp[]): string {
    return props.map((prop) => `AP_${prop}`).join(', ')
}

function assertRequired({ props, when, reason }: ConditionalPropsParams): void {
    const missing = props.filter((prop) => !isSet(prop))
    if (when && missing.length > 0) {
        throw new Error(JSON.stringify({
            message: `${envNames(missing)} must be set ${reason}`,
            docUrl: ENV_DOCS_URL,
        }))
    }
}

function assertAllOrNone(props: SystemProp[]): void {
    const missing = props.filter((prop) => !isSet(prop))
    if (missing.length > 0 && missing.length < props.length) {
        throw new Error(JSON.stringify({
            message: `Set all of ${envNames(props)} or none of them. Missing: ${envNames(missing)}`,
            docUrl: ENV_DOCS_URL,
        }))
    }
}

function partlySetWarning({ props, effect }: PartlySetParams): string[] {
    const missing = props.filter((prop) => !isSet(prop))
    if (missing.length === 0 || missing.length === props.length) {
        return []
    }
    return [`${envNames(missing)} is not set, so ${effect}`]
}

function ignoredWarning({ props, when, reason }: ConditionalPropsParams): string[] {
    const ignored = props.filter(isSet)
    if (!when || ignored.length === 0) {
        return []
    }
    return [`${envNames(ignored)} is ignored ${reason}`]
}

function aboveWarning({ lower, upper }: AboveParams): string[] {
    const lowerValue = system.getNumber(lower)
    const upperValue = system.getNumber(upper)
    if (isNil(lowerValue) || isNil(upperValue) || lowerValue <= upperValue) {
        return []
    }
    return [`AP_${lower} (${lowerValue}) is above AP_${upper} (${upperValue})`]
}

function assertGroupsAreComplete(): void {
    const databaseType = system.get(AppSystemProp.DB_TYPE)
    assertRequired({
        props: [AppSystemProp.POSTGRES_HOST, AppSystemProp.POSTGRES_PORT, AppSystemProp.POSTGRES_DATABASE, AppSystemProp.POSTGRES_USERNAME, AppSystemProp.POSTGRES_PASSWORD],
        when: databaseType === DatabaseType.POSTGRES && !isSet(AppSystemProp.POSTGRES_URL),
        reason: 'when AP_POSTGRES_URL is not set',
    })
    const redisType = system.get(AppSystemProp.REDIS_TYPE)
    assertRequired({
        props: [AppSystemProp.REDIS_HOST, AppSystemProp.REDIS_PORT],
        when: redisType === RedisType.STANDALONE && !isSet(AppSystemProp.REDIS_URL),
        reason: 'when AP_REDIS_URL is not set',
    })
    assertRequired({
        props: [AppSystemProp.REDIS_SENTINEL_HOSTS, AppSystemProp.REDIS_SENTINEL_NAME],
        when: redisType === RedisType.SENTINEL,
        reason: 'with AP_REDIS_TYPE=SENTINEL',
    })
    const usesS3 = system.get(AppSystemProp.FILE_STORAGE_LOCATION) === FileLocation.S3
    assertRequired({
        props: [AppSystemProp.S3_BUCKET],
        when: usesS3,
        reason: 'with AP_FILE_STORAGE_LOCATION=S3',
    })
    if (usesS3 && system.getBoolean(AppSystemProp.S3_USE_IRSA) !== true) {
        assertAllOrNone([AppSystemProp.S3_ACCESS_KEY_ID, AppSystemProp.S3_SECRET_ACCESS_KEY])
    }
}

function collectConfigurationWarnings(): string[] {
    const redisType = system.get(AppSystemProp.REDIS_TYPE)
    return [
        ...ignoredWarning({
            props: [AppSystemProp.POSTGRES_HOST, AppSystemProp.POSTGRES_PORT, AppSystemProp.POSTGRES_DATABASE, AppSystemProp.POSTGRES_USERNAME, AppSystemProp.POSTGRES_PASSWORD],
            when: isSet(AppSystemProp.POSTGRES_URL),
            reason: 'because AP_POSTGRES_URL is set',
        }),
        ...ignoredWarning({
            props: [AppSystemProp.POSTGRES_MIGRATION_URL],
            when: system.get(AppSystemProp.DB_TYPE) !== DatabaseType.POSTGRES,
            reason: 'unless AP_DB_TYPE=POSTGRES',
        }),
        ...ignoredWarning({
            props: [AppSystemProp.POSTGRES_SSL_CA],
            when: system.get(AppSystemProp.POSTGRES_USE_SSL) !== 'true',
            reason: 'unless AP_POSTGRES_USE_SSL=true',
        }),
        ...ignoredWarning({
            props: [AppSystemProp.REDIS_HOST, AppSystemProp.REDIS_PORT, AppSystemProp.REDIS_USER, AppSystemProp.REDIS_PASSWORD, AppSystemProp.REDIS_DB, AppSystemProp.REDIS_USE_SSL, AppSystemProp.REDIS_SSL_CA_FILE],
            when: redisType === RedisType.STANDALONE && isSet(AppSystemProp.REDIS_URL),
            reason: 'because AP_REDIS_URL is set',
        }),
        ...ignoredWarning({
            props: [AppSystemProp.REDIS_DB, AppSystemProp.REDIS_URL],
            when: redisType === RedisType.SENTINEL,
            reason: 'with AP_REDIS_TYPE=SENTINEL',
        }),
        ...ignoredWarning({
            props: [AppSystemProp.S3_ACCESS_KEY_ID, AppSystemProp.S3_SECRET_ACCESS_KEY],
            when: system.getBoolean(AppSystemProp.S3_USE_IRSA) === true,
            reason: 'because AP_S3_USE_IRSA=true',
        }),
        ...ignoredWarning({
            props: [AppSystemProp.LOKI_USERNAME, AppSystemProp.LOKI_PASSWORD],
            when: !isSet(AppSystemProp.LOKI_URL),
            reason: 'because AP_LOKI_URL is not set',
        }),
        ...partlySetWarning({
            props: [AppSystemProp.SMTP_HOST, AppSystemProp.SMTP_PORT, AppSystemProp.SMTP_USERNAME, AppSystemProp.SMTP_PASSWORD],
            effect: 'emails are not sent',
        }),
        ...partlySetWarning({
            props: [AppSystemProp.TURNSTILE_SITE_KEY, AppSystemProp.TURNSTILE_SECRET_KEY],
            effect: 'the Turnstile check is off',
        }),
        ...partlySetWarning({
            props: [AppSystemProp.GOOGLE_CLIENT_ID, AppSystemProp.GOOGLE_CLIENT_SECRET],
            effect: 'Google sign-in is off',
        }),
        ...partlySetWarning({
            props: [AppSystemProp.QUEUE_UI_USERNAME, AppSystemProp.QUEUE_UI_PASSWORD],
            effect: 'the queue UI is off',
        }),
        ...partlySetWarning({
            props: [AppSystemProp.BETTERSTACK_HOST, AppSystemProp.BETTERSTACK_TOKEN],
            effect: 'logs are not sent to Better Stack',
        }),
        ...partlySetWarning({
            props: [AppSystemProp.AXIOM_TOKEN, AppSystemProp.AXIOM_DATASET],
            effect: 'logs are not sent to Axiom',
        }),
        ...partlySetWarning({
            props: [AppSystemProp.CLOUDFLARE_API_TOKEN, AppSystemProp.CLOUDFLARE_ZONE_ID],
            effect: 'custom domains cannot be managed',
        }),
        ...aboveWarning({ lower: AppSystemProp.WEBHOOK_TIMEOUT_SECONDS, upper: AppSystemProp.FLOW_TIMEOUT_SECONDS }),
    ]
}

const booleanValidator = envValidators.boolean
const stringValidator = envValidators.nonEmpty
const urlValidator = envValidators.httpUrl
const enumValidator = envValidators.enumOf

const systemPropValidators: Record<SystemProp, EnvValidator> = {
    // AppSystemProp
    [AppSystemProp.ALLOW_OPEN_SIGN_UP]: booleanValidator,
    [AppSystemProp.EXECUTION_MODE]: enumValidator(Object.values(ExecutionMode)),
    [AppSystemProp.LOG_LEVEL]: enumValidator(['fatal', 'error', 'warn', 'info', 'debug', 'trace']),
    [AppSystemProp.LOG_PRETTY]: booleanValidator,
    [AppSystemProp.LOG_FILE]: booleanValidator,
    [AppSystemProp.ENVIRONMENT]: enumValidator(Object.values(ApEnvironment)),
    [AppSystemProp.TRIGGER_TIMEOUT_SECONDS]: envValidators.integer({ min: 1 }),
    [AppSystemProp.TRIGGER_HOOKS_TIMEOUT_SECONDS]: envValidators.integer({ min: 1 }),
    [AppSystemProp.FLOW_TIMEOUT_SECONDS]: envValidators.integer({ min: 1 }),
    [AppSystemProp.EVENT_DESTINATION_TIMEOUT_SECONDS]: envValidators.integer({ min: 1 }),
    [AppSystemProp.PAUSED_FLOW_TIMEOUT_DAYS]: envValidators.integer({ min: 1 }),
    [AppSystemProp.APP_WEBHOOK_SECRETS]: envValidators.jsonObject,
    [AppSystemProp.MAX_BARRIER_SIGNALS]: envValidators.integer(maxBarrierSignalsBounds),
    [AppSystemProp.MAX_FILE_SIZE_MB]: envValidators.integer({ min: 1 }),
    [AppSystemProp.AI_CREDIT_USD_VALUE]: positiveFiniteNumberValidator,
    [AppSystemProp.MAX_FLOW_RUN_LOG_SIZE_MB]: envValidators.integer({ min: 1 }),
    [AppSystemProp.FLOW_RUN_LOG_INPUT_TRUNCATE_THRESHOLD_KB]: envValidators.integer({ min: 1 }),
    [AppSystemProp.FLOW_RUN_LOG_SLICE_THRESHOLD_KB]: envValidators.integer({ min: 1 }),
    [AppSystemProp.SANDBOX_MEMORY_LIMIT]: envValidators.integer({ min: 1 }),
    [AppSystemProp.SANDBOX_PROPAGATED_ENV_VARS]: envValidators.listOf(envValidators.nonEmpty),
    [AppSystemProp.SENTRY_DSN]: urlValidator,
    [AppSystemProp.FRONTEND_SENTRY_DSN]: urlValidator,
    [AppSystemProp.RUNS_METADATA_UPDATE_CONCURRENCY]: envValidators.integer({ min: 1 }),
    [AppSystemProp.LOKI_PASSWORD]: stringValidator,
    [AppSystemProp.LOKI_URL]: urlValidator,
    [AppSystemProp.LOKI_USERNAME]: stringValidator,

    [AppSystemProp.BETTERSTACK_TOKEN]: stringValidator,
    [AppSystemProp.TURNSTILE_SECRET_KEY]: stringValidator,
    [AppSystemProp.TURNSTILE_SITE_KEY]: stringValidator,
    [AppSystemProp.BETTERSTACK_HOST]: stringValidator,
    [AppSystemProp.OTEL_ENABLED]: booleanValidator,
    [AppSystemProp.OTEL_QUEUE_METRICS_ENABLED]: booleanValidator,
    [AppSystemProp.HYPERDX_TOKEN]: stringValidator,
    [AppSystemProp.AXIOM_TOKEN]: stringValidator,
    [AppSystemProp.AXIOM_DATASET]: stringValidator,
    [AppSystemProp.FRONTEND_URL]: frontendUrlValidator,
    [AppSystemProp.MCP_URL]: urlValidator,
    [AppSystemProp.CONTAINER_TYPE]: enumValidator(Object.values(ContainerType)),
    [AppSystemProp.PORT]: envValidators.port,
    [AppSystemProp.CONSOLE_API_SECRET_KEY]: stringValidator,
    // AppSystemProp
    [AppSystemProp.API_KEY]: stringValidator,
    [AppSystemProp.TEMPLATES_API_KEY]: stringValidator,
    [AppSystemProp.TEMPLATE_MANAGER_API_KEY]: stringValidator,
    [AppSystemProp.API_RATE_LIMIT_AUTHN_ENABLED]: booleanValidator,
    [AppSystemProp.API_RATE_LIMIT_AUTHN_MAX]: envValidators.integer({ min: 1 }),
    [AppSystemProp.API_RATE_LIMIT_AUTHN_WINDOW]: stringValidator,
    [AppSystemProp.API_RATE_LIMIT_EMAIL_CODE_MAX]: envValidators.integer({ min: 1 }),
    [AppSystemProp.CLIENT_REAL_IP_HEADER]: stringValidator,
    [AppSystemProp.CLOUD_AUTH_ENABLED]: booleanValidator,
    [AppSystemProp.CONFIG_PATH]: stringValidator,
    [AppSystemProp.DB_TYPE]: enumValidator(Object.values(DatabaseType)),
    [AppSystemProp.DEV_PIECES]: stringValidator,
    [AppSystemProp.ENCRYPTION_KEY]: stringValidator,
    [AppSystemProp.EXECUTION_DATA_RETENTION_DAYS]: envValidators.integer({ min: 1 }),
    [AppSystemProp.AUDIT_LOG_RETENTION_DAYS]: auditLogRetentionDaysValidator,
    [AppSystemProp.AUDIT_LOG_RETENTION_PAUSED]: booleanValidator,
    [AppSystemProp.JWT_SECRET]: stringValidator,
    [AppSystemProp.DEFAULT_CONCURRENT_JOBS_LIMIT]: envValidators.integer({ min: 1 }),
    [AppSystemProp.PIECES_SYNC_MODE]: enumValidator(Object.values(PieceSyncMode)),
    [AppSystemProp.POSTGRES_DATABASE]: stringValidator,
    [AppSystemProp.POSTGRES_HOST]: stringValidator,
    [AppSystemProp.POSTGRES_PASSWORD]: stringValidator,
    [AppSystemProp.POSTGRES_PORT]: envValidators.port,
    [AppSystemProp.POSTGRES_SSL_CA]: stringValidator,
    [AppSystemProp.POSTGRES_URL]: envValidators.urlWithProtocol(['postgres:', 'postgresql:']),
    [AppSystemProp.POSTGRES_MIGRATION_URL]: envValidators.urlWithProtocol(['postgres:', 'postgresql:']),
    [AppSystemProp.POSTGRES_USERNAME]: stringValidator,
    [AppSystemProp.POSTGRES_USE_SSL]: booleanValidator,
    [AppSystemProp.POSTGRES_POOL_SIZE]: envValidators.integer({ min: 1 }),
    [AppSystemProp.POSTGRES_IDLE_TIMEOUT_MS]: envValidators.integer({ min: 0 }),
    [AppSystemProp.PROJECT_RATE_LIMITER_ENABLED]: booleanValidator,
    [AppSystemProp.QUEUE_UI_PASSWORD]: stringValidator,
    [AppSystemProp.QUEUE_UI_USERNAME]: stringValidator,
    [AppSystemProp.REDIS_TYPE]: enumValidator(Object.values(RedisType)),
    [AppSystemProp.REDIS_FAILED_JOB_RETENTION_DAYS]: envValidators.integer({ min: 1 }),
    [AppSystemProp.REDIS_FAILED_JOB_RETENTION_MAX_COUNT]: envValidators.integer({ min: 0 }),
    [AppSystemProp.REDIS_SSL_CA_FILE]: stringValidator,
    [AppSystemProp.REDIS_DB]: envValidators.integer({ min: 0 }),
    [AppSystemProp.REDIS_HOST]: stringValidator,
    [AppSystemProp.REDIS_PASSWORD]: stringValidator,
    [AppSystemProp.REDIS_PORT]: envValidators.port,
    [AppSystemProp.REDIS_URL]: stringValidator,
    [AppSystemProp.REDIS_USER]: stringValidator,
    [AppSystemProp.REDIS_USE_SSL]: booleanValidator,
    [AppSystemProp.REDIS_SENTINEL_ROLE]: enumValidator(['master', 'slave']),
    [AppSystemProp.REDIS_SENTINEL_HOSTS]: envValidators.listOf(envValidators.hostAndPort),
    [AppSystemProp.REDIS_SENTINEL_NAME]: stringValidator,
    [AppSystemProp.USE_CDN_FOR_BUNDLES]: booleanValidator,
    [AppSystemProp.S3_ACCESS_KEY_ID]: stringValidator,
    [AppSystemProp.S3_BUCKET]: stringValidator,
    [AppSystemProp.S3_ENDPOINT]: urlValidator,
    [AppSystemProp.S3_REGION]: stringValidator,
    [AppSystemProp.S3_SECRET_ACCESS_KEY]: stringValidator,
    [AppSystemProp.S3_USE_SIGNED_URLS]: booleanValidator,
    [AppSystemProp.S3_USE_IRSA]: booleanValidator,
    [AppSystemProp.SMTP_HOST]: stringValidator,
    [AppSystemProp.SMTP_PASSWORD]: stringValidator,
    [AppSystemProp.SMTP_PORT]: envValidators.port,
    [AppSystemProp.SMTP_SENDER_EMAIL]: (value: string) => value.includes('@') ? true : 'Value must be a valid email address',
    [AppSystemProp.SMTP_SENDER_NAME]: stringValidator,
    [AppSystemProp.SMTP_TLS_REJECT_UNAUTHORIZED]: booleanValidator,
    [AppSystemProp.SMTP_USERNAME]: stringValidator,
    [AppSystemProp.TELEMETRY_ENABLED]: booleanValidator,
    [AppSystemProp.TOOL_SEARCH_ENABLED]: booleanValidator,
    [AppSystemProp.TRIGGER_DEFAULT_POLL_INTERVAL]: envValidators.integer({ min: 1 }),
    [AppSystemProp.WEBHOOK_TIMEOUT_SECONDS]: envValidators.integer({ min: 1 }),
    [AppSystemProp.ZEROBOUNCE_API_KEY]: stringValidator,
    [AppSystemProp.LOAD_TRANSLATIONS_FOR_DEV_PIECES]: booleanValidator,
    [AppSystemProp.APPSUMO_TOKEN]: stringValidator,
    [AppSystemProp.APOLLO_API_KEY]: stringValidator,
    [AppSystemProp.AUTUMN_CONSOLE_URL]: urlValidator,
    [AppSystemProp.FILE_STORAGE_LOCATION]: enumValidator(Object.values(FileLocation)),
    [AppSystemProp.FIREBASE_HASH_PARAMETERS]: stringValidator,
    [AppSystemProp.INTERNAL_URL]: urlValidator,
    [AppSystemProp.EDITION]: enumValidator(Object.values(ApEdition)),
    [AppSystemProp.OPENROUTER_PROVISION_KEY]: stringValidator,
    [AppSystemProp.OPENAI_API_KEY]: stringValidator,
    [AppSystemProp.SCIM_DEFAULT_PROJECT_ROLE]: enumValidator(Object.values(DefaultProjectRole)),

    // AppSystemProp
    // Cloud
    [AppSystemProp.GOOGLE_CLIENT_ID]: stringValidator,
    [AppSystemProp.GOOGLE_CLIENT_SECRET]: stringValidator,

    // Cloudflare
    [AppSystemProp.CLOUDFLARE_API_TOKEN]: stringValidator,
    [AppSystemProp.CLOUDFLARE_API_BASE]: urlValidator,
    [AppSystemProp.CLOUDFLARE_SAAS_FALLBACK_ORIGIN]: stringValidator,
    [AppSystemProp.CLOUDFLARE_ZONE_ID]: stringValidator,

    // Tables
    [AppSystemProp.MAX_RECORDS_PER_TABLE]: envValidators.integer({ min: 1 }),
    [AppSystemProp.MAX_FIELDS_PER_TABLE]: envValidators.integer({ min: 1 }),

    [AppSystemProp.ENABLE_FLOW_ON_PUBLISH]: booleanValidator,
    [AppSystemProp.ENFORCE_CONNECTION_PIECE_BINDING]: booleanValidator,

    // Webhook payload limits
    [AppSystemProp.MAX_WEBHOOK_PAYLOAD_SIZE_MB]: envValidators.integer({ min: 1 }),
    [AppSystemProp.WEBHOOK_PAYLOAD_INLINE_THRESHOLD_KB]: envValidators.integer({ min: 0 }),

    // Canary
    [AppSystemProp.CANARY_APP_URL]: urlValidator,
    [AppSystemProp.IS_CANARY_APP]: booleanValidator,
    // SSRF protection
    [AppSystemProp.SSRF_ALLOW_LIST]: stringValidator,

    // Embed
    [AppSystemProp.ALLOWED_EMBED_ORIGINS]: envValidators.listOf(envValidators.origin),
    [AppSystemProp.NETWORK_MODE]: enumValidator(Object.values(NetworkMode)),

    // On-call
    [AppSystemProp.PAGE_ONCALL_WEBHOOK]: urlValidator,

    // Knowledge base
    [AppSystemProp.QDRANT_URL]: urlValidator,
    [AppSystemProp.QDRANT_API_KEY]: stringValidator,
    [AppSystemProp.QDRANT_SCALAR_QUANTIZATION]: booleanValidator,
    [AppSystemProp.KNOWLEDGE_BASE_CHUNK_SIZE]: envValidators.integer({ min: 200, max: 20_000 }),
    [AppSystemProp.KNOWLEDGE_BASE_CHUNK_OVERLAP]: envValidators.integer({ min: 0, max: 10_000 }),
    [AppSystemProp.KNOWLEDGE_BASE_EMBEDDING_DIMENSIONS]: envValidators.integer({ min: 64, max: 4096 }),

    // evlog sampling / slow-event threshold
    [AppSystemProp.LOG_SAMPLE_RATE_INFO]: envValidators.integer({ min: 0, max: 100 }),
    [AppSystemProp.MODEL_CATALOG_URL]: urlValidator,
    [AppSystemProp.MODEL_TIERS_URL]: urlValidator,
    [AppSystemProp.LOG_KEEP_SLOW_MS]: envValidators.integer({ min: 0 }),
}



function propsIgnoredInCurrentMode(): SystemProp[] {
    const redisType = system.get(AppSystemProp.REDIS_TYPE)
    const redisUsesUrl = redisType === RedisType.STANDALONE && isSet(AppSystemProp.REDIS_URL)
    return [
        ...(system.get(AppSystemProp.DB_TYPE) === DatabaseType.PGLITE ? POSTGRES_PROPS : []),
        ...(isSet(AppSystemProp.POSTGRES_URL) ? POSTGRES_FIELD_PROPS : []),
        ...(redisType === RedisType.MEMORY ? [...REDIS_CONNECTION_PROPS, ...REDIS_SENTINEL_PROPS] : []),
        ...(redisType === RedisType.STANDALONE ? REDIS_SENTINEL_PROPS : []),
        ...(redisUsesUrl ? REDIS_FIELD_PROPS : []),
        ...(redisType === RedisType.SENTINEL ? REDIS_PROPS_UNUSED_BY_SENTINEL : []),
        ...(system.get(AppSystemProp.FILE_STORAGE_LOCATION) === FileLocation.DB ? S3_PROPS : []),
    ]
}

function validateSystemPropTypes(): Partial<Record<SystemProp, string>> {
    const ignoredProps = propsIgnoredInCurrentMode()
    return Object.fromEntries(Object.values(AppSystemProp).flatMap((prop) => {
        const value = system.get(prop)
        if (isNil(value) || value === '' || ignoredProps.includes(prop)) {
            return []
        }
        const result = systemPropValidators[prop](value)
        if (result === true) {
            return []
        }
        const shownValue = SECRET_PROPS.includes(prop) ? '(hidden)' : value
        return [[prop, `Current value: ${shownValue}. Expected: ${result}`]]
    }))
}

export const validateEnvPropsOnStartup = async (log: FastifyBaseLogger): Promise<void> => {

    const environment = system.get(AppSystemProp.ENVIRONMENT)
    const errors = validateSystemPropTypes()
    if (Object.keys(errors).length > 0) {
        throw new Error(JSON.stringify({
            message: 'Some environment variables have invalid values. Fix them and start again.',
            errors,
            docUrl: ENV_DOCS_URL,
        }))
    }
    assertGroupsAreComplete()
    const warnings = collectConfigurationWarnings()
    if (warnings.length > 0) {
        log.warn({ warnings }, '[validateEnvPropsOnStartup]')
    }

    const fileStorageLocation = system.get(AppSystemProp.FILE_STORAGE_LOCATION)

    if (environment !== ApEnvironment.TESTING && fileStorageLocation === FileLocation.S3) {
        try {
            await s3Helper(log).validateS3Configuration()
        }
        catch (error: unknown) {
            throw new Error(JSON.stringify({
                error: inspect(error),
                message: 'S3 validation failed. Check your configuration and credentials.',
                docUrl: 'https://www.activepieces.com/docs/install/configuration/overview#configure-s3-optional',
            }))
        }
    }

    const codeSandboxType = process.env.AP_CODE_SANDBOX_TYPE
    if (!isNil(codeSandboxType)) {
        throw new Error(JSON.stringify({
            message: 'AP_CODE_SANDBOX_TYPE is deprecated, please use AP_EXECUTION_MODE instead',
            docUrl: 'https://www.activepieces.com/docs/install/configuration/overview',
        }))
    }
    const encryptionKey = await encryptUtils.getEncryptionKey()
    const isValidHexKey = encryptionKey && /^[A-Za-z0-9]{32}$/.test(encryptionKey)
    if (!isValidHexKey) {
        throw new Error(JSON.stringify({
            message: 'AP_ENCRYPTION_KEY is missing or invalid. It must be a 32-character hexadecimal string (representing 16 bytes). You can generate one using the command: `openssl rand -hex 16`',
            docUrl: 'https://www.activepieces.com/docs/install/configuration/environment-variables',
        }))
    }
    const isApp = system.isApp()
    if (isApp) {
        const rentionPeriod = system.getNumberOrThrow(AppSystemProp.EXECUTION_DATA_RETENTION_DAYS)
        const maximumPausedFlowTimeout = system.getNumberOrThrow(AppSystemProp.PAUSED_FLOW_TIMEOUT_DAYS)
        if (maximumPausedFlowTimeout > rentionPeriod) {
            throw new Error(JSON.stringify({
                message: 'AP_PAUSED_FLOW_TIMEOUT_DAYS can not exceed AP_EXECUTION_DATA_RETENTION_DAYS',
            }))
        }
    }

    const jwtSecret = await jwtUtils.getJwtSecret()
    if (isNil(jwtSecret)) {
        throw new Error(JSON.stringify({
            message: 'AP_JWT_SECRET is undefined, please define it in the environment variables',
            docUrl: 'https://www.activepieces.com/docs/install/configuration/environment-variables',
        }))
    }

    const edition = system.getEdition()
    if ([ApEdition.CLOUD, ApEdition.ENTERPRISE].includes(edition) && environment === ApEnvironment.PRODUCTION) {
        const executionMode = system.getOrThrow<ExecutionMode>(AppSystemProp.EXECUTION_MODE)
        if (![ExecutionMode.SANDBOX_PROCESS, ExecutionMode.SANDBOX_CODE_ONLY, ExecutionMode.SANDBOX_CODE_AND_PROCESS].includes(executionMode)) {
            throw new Error(JSON.stringify({
                message: `Execution mode ${executionMode} is no longer supported in this edition, check the documentation for recent changes`,
                docUrl: 'https://www.activepieces.com/docs/install/configuration/overview',
            }))
        }
    }

    assertMcpUrlHasDistinctHost()
}

const ENV_DOCS_URL = 'https://www.activepieces.com/docs/install/configuration/environment-variables'

const POSTGRES_PROPS: SystemProp[] = [AppSystemProp.POSTGRES_URL, AppSystemProp.POSTGRES_MIGRATION_URL, AppSystemProp.POSTGRES_HOST, AppSystemProp.POSTGRES_PORT, AppSystemProp.POSTGRES_DATABASE, AppSystemProp.POSTGRES_USERNAME, AppSystemProp.POSTGRES_PASSWORD, AppSystemProp.POSTGRES_USE_SSL, AppSystemProp.POSTGRES_SSL_CA, AppSystemProp.POSTGRES_POOL_SIZE, AppSystemProp.POSTGRES_IDLE_TIMEOUT_MS]

const POSTGRES_FIELD_PROPS: SystemProp[] = [AppSystemProp.POSTGRES_HOST, AppSystemProp.POSTGRES_PORT, AppSystemProp.POSTGRES_DATABASE, AppSystemProp.POSTGRES_USERNAME, AppSystemProp.POSTGRES_PASSWORD, AppSystemProp.POSTGRES_IDLE_TIMEOUT_MS]

const REDIS_FIELD_PROPS: SystemProp[] = [AppSystemProp.REDIS_HOST, AppSystemProp.REDIS_PORT, AppSystemProp.REDIS_USER, AppSystemProp.REDIS_PASSWORD, AppSystemProp.REDIS_DB, AppSystemProp.REDIS_USE_SSL, AppSystemProp.REDIS_SSL_CA_FILE]

const REDIS_PROPS_UNUSED_BY_SENTINEL: SystemProp[] = [AppSystemProp.REDIS_URL, AppSystemProp.REDIS_HOST, AppSystemProp.REDIS_PORT, AppSystemProp.REDIS_DB]

const REDIS_CONNECTION_PROPS: SystemProp[] = [AppSystemProp.REDIS_URL, AppSystemProp.REDIS_HOST, AppSystemProp.REDIS_PORT, AppSystemProp.REDIS_USER, AppSystemProp.REDIS_PASSWORD, AppSystemProp.REDIS_DB, AppSystemProp.REDIS_USE_SSL, AppSystemProp.REDIS_SSL_CA_FILE]

const REDIS_SENTINEL_PROPS: SystemProp[] = [AppSystemProp.REDIS_SENTINEL_HOSTS, AppSystemProp.REDIS_SENTINEL_NAME, AppSystemProp.REDIS_SENTINEL_ROLE]

const S3_PROPS: SystemProp[] = [
    AppSystemProp.S3_BUCKET,
    AppSystemProp.S3_REGION,
    AppSystemProp.S3_ENDPOINT,
    AppSystemProp.S3_ACCESS_KEY_ID,
    AppSystemProp.S3_SECRET_ACCESS_KEY,
    AppSystemProp.S3_USE_IRSA,
]

const SECRET_PROPS: SystemProp[] = [AppSystemProp.API_KEY, AppSystemProp.APP_WEBHOOK_SECRETS, AppSystemProp.ENCRYPTION_KEY, AppSystemProp.JWT_SECRET, AppSystemProp.POSTGRES_PASSWORD, AppSystemProp.POSTGRES_URL, AppSystemProp.POSTGRES_MIGRATION_URL, AppSystemProp.POSTGRES_SSL_CA, AppSystemProp.REDIS_PASSWORD, AppSystemProp.REDIS_URL, AppSystemProp.SENTRY_DSN, AppSystemProp.LOKI_URL, AppSystemProp.PAGE_ONCALL_WEBHOOK, AppSystemProp.QDRANT_API_KEY]

type ConditionalPropsParams = {
    props: SystemProp[]
    when: boolean
    reason: string
}

type PartlySetParams = {
    props: SystemProp[]
    effect: string
}

type AboveParams = {
    lower: SystemProp
    upper: SystemProp
}
