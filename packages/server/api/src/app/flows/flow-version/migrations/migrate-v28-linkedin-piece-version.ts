import { FlowActionType, flowStructureUtil, FlowTriggerType, FlowVersion } from '@activepieces/shared'
import { Migration } from '.'

export const migrateV28LinkedinPieceVersion: Migration = {
    targetSchemaVersion: '28',
    migrate: async (flowVersion: FlowVersion): Promise<FlowVersion> => {
        const newVersion = flowStructureUtil.transferFlow(flowVersion, (step) => {
            if (step.type !== FlowActionType.PIECE && step.type !== FlowTriggerType.PIECE) {
                return step
            }
            if (step.settings.pieceName !== LINKEDIN_PIECE_NAME || !BROKEN_PIECE_VERSIONS.has(step.settings.pieceVersion)) {
                return step
            }
            return {
                ...step,
                settings: {
                    ...step.settings,
                    pieceVersion: FIXED_PIECE_VERSION,
                },
            }
        })
        return { ...newVersion, schemaVersion: '29' }
    },
}

const LINKEDIN_PIECE_NAME = '@activepieces/piece-linkedin'
// These builds send LinkedIn-Version 202511, which LinkedIn sunset on 2026-11-16, so every
// /rest/ call fails with 426. Their props match 0.6.7, which only changes the header.
const BROKEN_PIECE_VERSIONS = new Set([
    '0.4.0',
    '0.5.0',
    '0.5.1',
    '0.6.0',
    '0.6.1',
    '0.6.2',
    '0.6.3',
    '0.6.4',
    '0.6.5',
    '0.6.6',
])
const FIXED_PIECE_VERSION = '0.6.7'
