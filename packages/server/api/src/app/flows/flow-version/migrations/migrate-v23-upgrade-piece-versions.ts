import { FlowVersion } from '@activepieces/shared'
import { system } from '../../../helper/system/system'
import { pieceUpgradeService } from '../piece-upgrade.service'
import type { Migration, MigrationContext } from '.'

export const migrateV23UpgradePieceVersions: Migration = {
    targetSchemaVersion: '23',
    movesPieces: {
        exempt: 'Register-driven: moves every step on the piece upgrade register (730 pieces) to its target version, so it has no fixed list of moves. Every version that can show the Upgrades page already runs it, and a retarget ships as a new migration with its own declaration.',
    },
    migrate: async (flowVersion: FlowVersion, context?: MigrationContext): Promise<FlowVersion> => {
        const log = context?.log ?? system.globalLogger()
        const result = await pieceUpgradeService(log).migrateFlowVersion({ flowVersion, projectId: context?.projectId, platformId: context?.platformId })
        if (!result.migrated) {
            return flowVersion
        }
        return {
            ...result.flowVersion,
            schemaVersion: '24',
        }
    },
}

export const previewV23UpgradePieceVersions: Migration = {
    targetSchemaVersion: '23',
    movesPieces: migrateV23UpgradePieceVersions.movesPieces,
    migrate: async (flowVersion: FlowVersion, context?: MigrationContext): Promise<FlowVersion> => {
        const log = context?.log ?? system.globalLogger()
        const upgraded = await pieceUpgradeService(log).previewFlowVersion({ flowVersion })
        return {
            ...upgraded,
            schemaVersion: '24',
        }
    },
}
