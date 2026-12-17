import { ProjectId } from '@activepieces/core-utils'
import { FlowVersion, FlowVersionState, FlowVersionTemplate } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { migrateBranchToRouter } from './migrate-v0-branch-to-router'
import { migrateConnectionIds } from './migrate-v1-connection-ids'
import { migrateV10AiPiecesProviderId } from './migrate-v10-ai-pieces-provider-id'
import { migrateV11TablesToV2 } from './migrate-v11-tables-to-v2'
import { migrateV12FixPieceVersion } from './migrate-v12-fix-piece-version'
import { migrateV13AddNotes } from './migrate-v13-add-notes'
import { migrateV14AgentProviderModel } from './migrate-v14-agent-provider-model'
import { migrateV15AgentProviderModel } from './migrate-v15-agent-provider-model'
import { migrateV16AgentPieceToolNames } from './migrate-v16-agent-piece-tool-names'
import { migrateV17AddLastUpdatedDate } from './migrate-v17-add-last-updated-date'
import { migrateV18TablesFieldIds } from './migrate-v18-tables-find-records-field-ids'
import { migrateV19StripPieceVersionWildcards } from './migrate-v19-strip-piece-version-wildcards'
import { migrateAgentPieceV2 } from './migrate-v2-agent-piece'
import { migrateV20GoogleModelPrefix } from './migrate-v20-google-model-prefix'
import { migrateV21StepOutputNesting } from './migrate-v21-step-output-nesting'
import { migrateV22AgentStepToThinClient } from './migrate-v22-agent-step-to-thin-client'
import { migrateV23UpgradePieceVersions, previewV23UpgradePieceVersions } from './migrate-v23-upgrade-piece-versions'
import { migrateV24OpenaiPieceVersion } from './migrate-v24-openai-piece-version'
import { migrateV25HttpPieceVersion } from './migrate-v25-http-piece-version'
import { migrateV26AiPieceCostBilling } from './migrate-v26-ai-piece-cost-billing'
import { migrateV27OracleDatabasePieceVersion } from './migrate-v27-oracle-database-piece-version'
import { migrateAgentPieceV3 } from './migrate-v3-agent-piece'
import { migrateAgentPieceV4 } from './migrate-v4-agent-piece'
import { migrateHttpToWebhookV5 } from './migrate-v5-http-to-webhook'
import { migratePropertySettingsV6 } from './migrate-v6-property-settings'
import { moveAgentsToFlowVerion } from './migrate-v7-agents-to-flow-version'
import { cleanUpAgentTools } from './migrate-v8-agent-tools'
import { migrateV9AiPieces } from './migrate-v9-ai-pieces'
import { FlowMigrationPieceMoves } from './piece-moves'

export type MigrationContext = {
    log: FastifyBaseLogger
    projectId?: ProjectId
    platformId?: string
}

export type Migration = {
    targetSchemaVersion: string | undefined
    migrate: (flowVersion: FlowVersion, context?: MigrationContext) => Promise<FlowVersion>
    movesPieces?: FlowMigrationPieceMoves
}

const migrations: Migration[] = [
    migrateBranchToRouter,
    migrateConnectionIds,
    migrateAgentPieceV2,
    migrateAgentPieceV3,
    migrateAgentPieceV4,
    migrateHttpToWebhookV5,
    migratePropertySettingsV6,
    moveAgentsToFlowVerion,
    cleanUpAgentTools,
    migrateV9AiPieces,
    migrateV10AiPiecesProviderId,
    migrateV11TablesToV2,
    migrateV12FixPieceVersion,
    migrateV13AddNotes,
    migrateV14AgentProviderModel,
    migrateV15AgentProviderModel,
    migrateV16AgentPieceToolNames,
    migrateV17AddLastUpdatedDate,
    migrateV18TablesFieldIds,
    migrateV19StripPieceVersionWildcards,
    migrateV20GoogleModelPrefix,
    migrateV21StepOutputNesting,
    migrateV22AgentStepToThinClient,
    migrateV23UpgradePieceVersions,
    migrateV24OpenaiPieceVersion,
    migrateV25HttpPieceVersion,
    migrateV26AiPieceCostBilling,
    migrateV27OracleDatabasePieceVersion,
] as const

const previewMigrations: Migration[] = migrations.map((migration) => migration === migrateV23UpgradePieceVersions ? previewV23UpgradePieceVersions : migration)

async function applyChain({ chain, flowVersion, context }: { chain: Migration[], flowVersion: FlowVersion, context?: MigrationContext }): Promise<FlowVersion> {
    let migrated = flowVersion
    for (const migration of chain) {
        if (migrated.schemaVersion === migration.targetSchemaVersion) {
            migrated = await migration.migrate(migrated, context)
        }
    }
    return migrated
}

export const flowMigrations = {
    list: (): readonly Migration[] => migrations,
    apply: async (flowVersion: FlowVersion, context?: MigrationContext): Promise<FlowVersion> => {
        return applyChain({ chain: migrations, flowVersion, context })
    },
    preview: async (flowVersion: FlowVersion): Promise<FlowVersion> => {
        return applyChain({ chain: previewMigrations, flowVersion })
    },
}

export const migrateFlowVersionTemplate = async ({ trigger, schemaVersion, notes, valid, displayName }: Pick<FlowVersionTemplate, 'trigger' | 'schemaVersion' | 'notes' | 'valid' | 'displayName'>): Promise<FlowVersionTemplate> => {
    return flowMigrations.apply({
        agentIds: [],
        connectionIds: [],
        created: new Date().toISOString(),
        displayName,
        flowId: '',
        id: '',
        updated: new Date().toISOString(),
        updatedBy: '',
        valid,
        trigger,
        state: FlowVersionState.DRAFT,
        schemaVersion,
        notes: notes ?? [],
    })
}

export const migrateFlowVersionTemplateList = async (flowVersions: FlowVersionTemplate[]): Promise<FlowVersionTemplate[]> => {
    return Promise.all(flowVersions.map(async (flowVersion) => {
        return migrateFlowVersionTemplate(flowVersion)
    }))
}

