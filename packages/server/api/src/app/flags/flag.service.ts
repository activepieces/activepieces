import { isNil } from '@activepieces/core-utils'
import { apVersionUtil, posthogConfig } from '@activepieces/server-utils'
import { ApEdition, ApFlagId, ExecutionMode, Flag } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { In } from 'typeorm'
import { turnstile } from '../authentication/lib/turnstile'
import { repoFactory } from '../core/db/repo-factory'
import { federatedAuthnService } from '../ee/authentication/federated-authn/federated-authn-service'
import { smtpEmailSender } from '../ee/helper/email/email-sender/smtp-email-sender'
import { domainHelper } from '../helper/domain-helper'
import { auditLogRetentionCeiling } from '../helper/retention/audit-log-retention-ceiling'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { knowledgeBaseSchema } from '../knowledge-base/knowledge-base-schema'
import { platformSettings } from '../platform/platform-settings'
import { isToolSearchEnabled } from '../tool-search/tool-search-flag'
import { FlagEntity } from './flag.entity'
import { defaultTheme } from './theme'
import { webhookSecretsUtils } from './webhook-secrets-util'

const flagRepo = repoFactory(FlagEntity)

export const flagService = (log: FastifyBaseLogger) => ({
    save: async (flag: FlagType): Promise<Flag> => {
        return flagRepo().save({
            id: flag.id,
            value: flag.value,
        })
    },
    async getOne(flagId: ApFlagId): Promise<Flag | null> {
        return flagRepo().findOneBy({ id: flagId })
    },
    async getAll(): Promise<Flag[]> {
        const flags = await flagRepo().findBy({
            id: In([
                ApFlagId.SHOW_POWERED_BY_IN_FORM,
                ApFlagId.CLOUD_AUTH_ENABLED,
                ApFlagId.CURRENT_VERSION,
                ApFlagId.EDITION,
                ApFlagId.EMAIL_AUTH_ENABLED,
                ApFlagId.EMAIL_CODE_AUTH_ENABLED,
                ApFlagId.EXECUTION_DATA_RETENTION_DAYS,
                ApFlagId.ENVIRONMENT,
                ApFlagId.PUBLIC_URL,
                ApFlagId.PRIVACY_POLICY_URL,
                ApFlagId.PIECES_SYNC_MODE,
                ApFlagId.PRIVATE_PIECES_ENABLED,
                ApFlagId.FLOW_RUN_TIME_SECONDS,
                ApFlagId.SHOW_COMMUNITY,
                ApFlagId.SUPPORTED_APP_WEBHOOKS,
                ApFlagId.TEMPLATES_PROJECT_ID,
                ApFlagId.TERMS_OF_SERVICE_URL,
                ApFlagId.THEME,
                ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL,
                ApFlagId.THIRD_PARTY_AUTH_PROVIDERS_TO_SHOW_MAP,
                ApFlagId.SAML_AUTH_ACS_URL,
                ApFlagId.USER_CREATED,
                ApFlagId.WEBHOOK_URL_PREFIX,
                ApFlagId.ALLOW_NPM_PACKAGES_IN_CODE_STEP,
                ApFlagId.MAX_FIELDS_PER_TABLE,
                ApFlagId.MAX_RECORDS_PER_TABLE,
                ApFlagId.MAX_FILE_SIZE_MB,
                ApFlagId.TEMPLATES_CATEGORIES,
            ]),
        })
        const now = dayjs().toISOString()
        const created = now
        const updated = now
        const currentVersion = apVersionUtil.getCurrentRelease()
        flags.push(
            {
                id: ApFlagId.ENVIRONMENT,
                value: system.get(AppSystemProp.ENVIRONMENT),
                created,
                updated,
            },
            {
                id: ApFlagId.FRONTEND_SENTRY_DSN,
                value: system.get(AppSystemProp.FRONTEND_SENTRY_DSN) ?? null,
                created,
                updated,
            },
            {
                id: ApFlagId.POSTHOG_PROJECT_TOKEN,
                value: posthogConfig.projectToken(),
                created,
                updated,
            },
            {
                id: ApFlagId.AGENTS_CONFIGURED,
                // TODO (@abuaboud): add new check
                value: true,
                created,
                updated,
            },
            {
                id: ApFlagId.SHOW_ALERTS,
                value: system.getEdition() !== ApEdition.COMMUNITY,
                created,
                updated,
            },
            {
                id: ApFlagId.SHOW_PROJECT_MEMBERS,
                value: system.getEdition() !== ApEdition.COMMUNITY,
                created,
                updated,
            },
            {
                id: ApFlagId.SHOW_POWERED_BY_IN_FORM,
                value: true,
                created,
                updated,
            },
            {
                id: ApFlagId.PIECES_SYNC_MODE,
                value: system.get(AppSystemProp.PIECES_SYNC_MODE),
                created,
                updated,
            },
            {
                id: ApFlagId.ENABLE_FLOW_ON_PUBLISH,
                value: platformSettings.getBoolean('enableFlowOnPublish') ?? true,
                created,
                updated,
            },
            {
                id: ApFlagId.EXECUTION_DATA_RETENTION_DAYS,
                value: (platformSettings.getNumber('executionDataRetentionDays') ?? null),
                created,
                updated,
            },
            {
                id: ApFlagId.AUDIT_LOG_RETENTION_DAYS,
                value: auditLogRetentionCeiling.get(),
                created,
                updated,
            },
            {
                id: ApFlagId.AUDIT_LOG_RETENTION_PAUSED,
                value: system.getBoolean(AppSystemProp.AUDIT_LOG_RETENTION_PAUSED) === true,
                created,
                updated,
            },
            {
                id: ApFlagId.CLOUD_AUTH_ENABLED,
                value: system.getBoolean(AppSystemProp.CLOUD_AUTH_ENABLED) ?? true,
                created,
                updated,
            },
            {
                id: ApFlagId.EDITION,
                value: system.getEdition(),
                created,
                updated,
            },
            {
                id: ApFlagId.THIRD_PARTY_AUTH_PROVIDERS_TO_SHOW_MAP,
                value: {},
                created,
                updated,
            },
            {
                id: ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL,
                value: await federatedAuthnService(log).getThirdPartyRedirectUrl(),
                created,
                updated,
            },
            {
                id: ApFlagId.EMAIL_AUTH_ENABLED,
                value: true,
                created,
                updated,
            },
            {
                id: ApFlagId.EMAIL_CODE_AUTH_ENABLED,
                value: system.getEdition() === ApEdition.CLOUD && turnstile.isConfigured(),
                created,
                updated,
            },
            {
                id: ApFlagId.THEME,
                value: defaultTheme,
                created,
                updated,
            },
            {
                id: ApFlagId.SHOW_COMMUNITY,
                value: system.getEdition() !== ApEdition.ENTERPRISE,
                created,
                updated,
            },
            {
                id: ApFlagId.PRIVATE_PIECES_ENABLED,
                value: system.getEdition() !== ApEdition.COMMUNITY,
                created,
                updated,
            },
            {
                id: ApFlagId.PRIVACY_POLICY_URL,
                value: 'https://www.activepieces.com/privacy',
                created,
                updated,
            },
            {
                id: ApFlagId.TERMS_OF_SERVICE_URL,
                value: 'https://www.activepieces.com/terms',
                created,
                updated,
            },
            {
                id: ApFlagId.TOOL_SEARCH_ENABLED,
                value: isToolSearchEnabled(),
                created,
                updated,
            },
            {
                id: ApFlagId.PUBLIC_URL,
                value: await domainHelper.getPublicUrl({
                    path: '',
                }),
                created,
                updated,
            },
            {
                id: ApFlagId.MCP_URL,
                value: domainHelper.getMcpUrl({ path: '' }),
                created,
                updated,
            },
            {
                id: ApFlagId.FLOW_RUN_TIME_SECONDS,
                value: system.getNumberOrThrow(AppSystemProp.FLOW_TIMEOUT_SECONDS),
                created,
                updated,
            },
            {
                id: ApFlagId.TRIGGER_TIMEOUT_SECONDS,
                value: system.getNumberOrThrow(AppSystemProp.TRIGGER_TIMEOUT_SECONDS),
                created,
                updated,
            },
            {
                id: ApFlagId.FLOW_RUN_MEMORY_LIMIT_KB,
                value: system.getNumber(AppSystemProp.SANDBOX_MEMORY_LIMIT),
                created,
                updated,
            },
            {
                id: ApFlagId.FLOW_RUN_LOG_SIZE_LIMIT_MB,
                value: system.getNumber(AppSystemProp.MAX_FLOW_RUN_LOG_SIZE_MB),
                created,
                updated,
            },
            {
                id: ApFlagId.PAUSED_FLOW_TIMEOUT_DAYS,
                value: system.getNumber(AppSystemProp.PAUSED_FLOW_TIMEOUT_DAYS),
                created,
                updated,
            },
            {
                id: ApFlagId.WEBHOOK_TIMEOUT_SECONDS,
                value: (platformSettings.getNumber('webhookTimeoutSeconds') ?? null),
                created,
                updated,
            },
            {
                id: ApFlagId.CURRENT_VERSION,
                value: currentVersion,
                created,
                updated,
            },
            {
                id: ApFlagId.ALLOW_NPM_PACKAGES_IN_CODE_STEP,
                value: system.get(AppSystemProp.EXECUTION_MODE) !== ExecutionMode.SANDBOX_CODE_ONLY,
                created,
                updated,
            },
            {
                id: ApFlagId.MAX_RECORDS_PER_TABLE,
                value: (platformSettings.getNumber('maxRecordsPerTable') ?? null),
                created,
                updated,
            },
            {
                id: ApFlagId.MAX_FIELDS_PER_TABLE,
                value: (platformSettings.getNumber('maxFieldsPerTable') ?? null),
                created,
                updated,
            },
            {
                id: ApFlagId.MAX_FILE_SIZE_MB,
                value: system.getNumber(AppSystemProp.MAX_FILE_SIZE_MB),
                created,
                updated,
            },
            {
                id: ApFlagId.PROJECT_RATE_LIMITER_ENABLED,
                value: platformSettings.getBoolean('projectRateLimiterEnabled') ?? false,
                created,
                updated,
            },
            {
                id: ApFlagId.DEFAULT_CONCURRENT_JOBS_LIMIT,
                value: (platformSettings.getNumber('defaultConcurrentJobsLimit') ?? null),
                created,
                updated,
            },
            {
                id: ApFlagId.SMTP_CONFIGURED,
                value: smtpEmailSender(log).isSmtpConfigured(),
                created,
                updated,
            },
            {
                id: ApFlagId.TURNSTILE_SITE_KEY,
                value: turnstile.siteKey() ?? null,
                created,
                updated,
            },
            {
                id: ApFlagId.PGVECTOR_AVAILABLE,
                value: await knowledgeBaseSchema.isVectorExtensionInstalled(),
                created,
                updated,
            },
        )

        if (system.isApp()) {
            flags.push(
                {
                    id: ApFlagId.WEBHOOK_URL_PREFIX,
                    value: await domainHelper.getPublicApiUrl({
                        path: 'v1/webhooks',
                    }),
                    created,
                    updated,
                },
                {
                    id: ApFlagId.SUPPORTED_APP_WEBHOOKS,
                    value: getSupportedAppWebhooks(),
                    created,
                    updated,
                },
            )
        }
        return flags
    },

    aiCreditsEnabled(): boolean {
        return !isNil(system.get(AppSystemProp.OPENROUTER_PROVISION_KEY))
    },
})



function getSupportedAppWebhooks(): string[] {
    const webhookSecrets = system.get(AppSystemProp.APP_WEBHOOK_SECRETS)
    if (isNil(webhookSecrets)) {
        return []
    }
    const parsed = webhookSecretsUtils.parseWebhookSecrets(webhookSecrets)
    return Object.keys(parsed)
}

export type FlagType =
    | BaseFlagStructure<ApFlagId.PUBLIC_URL, string>
    | BaseFlagStructure<ApFlagId.USER_CREATED, boolean>
    | BaseFlagStructure<ApFlagId.WEBHOOK_URL_PREFIX, string>
    | BaseFlagStructure<ApFlagId.TEMPLATES_CATEGORIES, string[]>

type BaseFlagStructure<K extends ApFlagId, V> = {
    id: K
    value: V
}
