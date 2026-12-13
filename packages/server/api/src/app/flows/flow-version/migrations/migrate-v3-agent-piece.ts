import { FlowVersion } from '@activepieces/shared'
import { flowMigrationUtil } from './flow-migration-util'
import { Migration } from '.'
import { SHIPPED_BEFORE_UPGRADES_PAGE } from './piece-moves'

export const migrateAgentPieceV3: Migration = {
    targetSchemaVersion: '3',
    movesPieces: SHIPPED_BEFORE_UPGRADES_PAGE,
    migrate: async (flowVersion: FlowVersion): Promise<FlowVersion> => {
        const newVersion = flowMigrationUtil.pinPieceToVersion(flowVersion, '@activepieces/piece-agent', '0.2.2')
        return {
            ...newVersion,
            schemaVersion: '4',
        }
    },
} 