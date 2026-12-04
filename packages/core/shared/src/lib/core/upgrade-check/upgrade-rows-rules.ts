export enum UpgradeRowsExclusionReason {
    PERSONAL_DATA = 'personal-data',
    SENSITIVE_CONFIG = 'sensitive-config',
    LOG_SIZED = 'log-sized',
    NO_SCOPE = 'no-scope',
}

function exclusionOf({ entity }: { entity: string }): UpgradeRowsExclusionReason | null {
    return UPGRADE_ROWS_EXCLUSIONS[entity] ?? null
}

function isSecretColumn({ entity, column }: { entity: string, column: string }): boolean {
    return SECRET_COLUMN_PATTERNS.some((pattern) => pattern.test(column)) || SECRET_COLUMNS.includes(`${entity}.${column}`)
}

const SECRET_COLUMN_PATTERNS: RegExp[] = [
    /secret/i,
    /password/i,
    /token/i,
    /apiKey$/i,
    /privateKey$/i,
    /licenseKey$/i,
    /hash/i,
    /salt/i,
    /credential/i,
    /^auth$/i,
]

const SECRET_COLUMNS: string[] = [
    'app_connection.value',
    'variable.value',
    'event_destination.headers',
    'event_destination.url',
    'sso_provider.config',
    'ai_provider.config',
    'ai_tool_config.config',
    'otp.value',
]

export const UPGRADE_ROWS_EXCLUSIONS: Record<string, UpgradeRowsExclusionReason> = {
    'user_identity': UpgradeRowsExclusionReason.PERSONAL_DATA,
    'user': UpgradeRowsExclusionReason.PERSONAL_DATA,
    'user_invitation': UpgradeRowsExclusionReason.PERSONAL_DATA,
    'chat_personalization': UpgradeRowsExclusionReason.PERSONAL_DATA,
    'user_memory': UpgradeRowsExclusionReason.PERSONAL_DATA,
    'alert': UpgradeRowsExclusionReason.PERSONAL_DATA,
    'secret_manager_connection': UpgradeRowsExclusionReason.SENSITIVE_CONFIG,
    'mcp_oauth_authorization_code': UpgradeRowsExclusionReason.SENSITIVE_CONFIG,
    'mcp_oauth_token': UpgradeRowsExclusionReason.SENSITIVE_CONFIG,
    'flow_run': UpgradeRowsExclusionReason.LOG_SIZED,
    'trigger_event': UpgradeRowsExclusionReason.LOG_SIZED,
    'audit_event': UpgradeRowsExclusionReason.LOG_SIZED,
    'ai_usage_5m': UpgradeRowsExclusionReason.LOG_SIZED,
    'ai_usage_daily': UpgradeRowsExclusionReason.LOG_SIZED,
    'mcp_activity': UpgradeRowsExclusionReason.LOG_SIZED,
    'waitpoint': UpgradeRowsExclusionReason.LOG_SIZED,
    'waitpoint_signal': UpgradeRowsExclusionReason.LOG_SIZED,
    'file': UpgradeRowsExclusionReason.LOG_SIZED,
    'knowledge_base_chunk': UpgradeRowsExclusionReason.LOG_SIZED,
    'agent_conversation': UpgradeRowsExclusionReason.LOG_SIZED,
    'agent_task': UpgradeRowsExclusionReason.LOG_SIZED,
    'store-entry': UpgradeRowsExclusionReason.LOG_SIZED,
    'record': UpgradeRowsExclusionReason.LOG_SIZED,
    'cell': UpgradeRowsExclusionReason.LOG_SIZED,
    'tool_search_index': UpgradeRowsExclusionReason.LOG_SIZED,
    'flag': UpgradeRowsExclusionReason.NO_SCOPE,
    'flow_version': UpgradeRowsExclusionReason.NO_SCOPE,
    'piece_translation': UpgradeRowsExclusionReason.NO_SCOPE,
    'platform': UpgradeRowsExclusionReason.NO_SCOPE,
    'ai_usage_run': UpgradeRowsExclusionReason.NO_SCOPE,
    'mcp_oauth_client': UpgradeRowsExclusionReason.NO_SCOPE,
    'otp': UpgradeRowsExclusionReason.NO_SCOPE,
    'appsumo': UpgradeRowsExclusionReason.NO_SCOPE,
}

export const upgradeRowsRules = { exclusionOf, isSecretColumn }
