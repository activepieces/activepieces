import { FlowVersion } from '@activepieces/shared'
import { flowMigrationUtil } from './flow-migration-util'
import { Migration } from '.'
import { SHIPPED_BEFORE_UPGRADES_PAGE } from './piece-moves'

export const migrateAgentPieceV2: Migration = {
    targetSchemaVersion: '2',
    movesPieces: SHIPPED_BEFORE_UPGRADES_PAGE,
    migrate: async (flowVersion: FlowVersion): Promise<FlowVersion> => {
        const newVersion = flowMigrationUtil.pinPieceToVersion(flowVersion, '@activepieces/piece-agent', '0.2.0')
        return {
            ...newVersion,
            schemaVersion: '3',
        }
    },
} 