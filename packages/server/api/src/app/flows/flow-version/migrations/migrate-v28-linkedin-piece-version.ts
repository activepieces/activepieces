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
// Every build from 0.1.0 to 0.6.6 posts through /rest/ with a LinkedIn-Version that is missing
// or sunset (202312, 202411, 202511), so posting fails with 426. Their action names, props,
// dropdown values and OAuth scopes match 0.6.7, and 0.6.7 only adds post_urn to the output.
// 0.0.x is left out: it predates the piece-level connection and lacks the openid scope.
const BROKEN_PIECE_VERSIONS = new Set([
    '0.1.0',
    '0.1.1',
    '0.1.2',
    '0.1.3',
    '0.1.4',
    '0.1.5',
    '0.1.6',
    '0.1.7',
    '0.1.8',
    '0.1.9',
    '0.1.10',
    '0.1.11',
    '0.1.12',
    '0.1.13',
    '0.1.14',
    '0.1.15',
    '0.1.16',
    '0.1.17',
    '0.1.18',
    '0.1.19',
    '0.1.20',
    '0.2.0',
    '0.2.1',
    '0.2.2',
    '0.2.3',
    '0.2.4',
    '0.2.5',
    '0.2.6',
    '0.2.7',
    '0.2.8',
    '0.2.9',
    '0.3.0',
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
