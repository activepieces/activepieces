import { flowStructureUtil, FlowVersion } from '@activepieces/shared'
import { flowMigrationUtil } from './flow-migration-util'
import { SHIPPED_BEFORE_UPGRADES_PAGE } from './piece-moves'
import { Migration } from '.'

export const migrateAgentPieceV4: Migration = {
    targetSchemaVersion: '4',
    movesPieces: SHIPPED_BEFORE_UPGRADES_PAGE,
    migrate: async (flowVersion: FlowVersion): Promise<FlowVersion> => {
        const newVersion = flowMigrationUtil.pinPieceToVersion(flowVersion, '@activepieces/piece-agent', '0.2.4')
        const agentIds = flowStructureUtil.extractAgentIds(newVersion)
        return {
            ...newVersion,
            schemaVersion: '5',
            agentIds,
        }
    },
}

