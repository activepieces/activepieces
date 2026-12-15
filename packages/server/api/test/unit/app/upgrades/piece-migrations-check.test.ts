import { UpgradePieceMoveState } from '@activepieces/shared'
import { Catalogue, pieceMigrationsCheck, PieceStep } from '../../../../src/app/upgrades/built-in/piece-migrations-check'

describe('piece migrations check', () => {
    it('moves a step whose version is in a declared range to the declared version', () => {
        expect(pieceMigrationsCheck.destinationOf({ step: step({ pieceVersion: '0.7.9' }), moves: [move({ from: '>=0.7.0 <0.7.10', to: '0.7.10' })] })).toEqual({ to: '0.7.10', release: '0.97.0' })
    })

    it('leaves a step alone when its version, piece or action is not in the move', () => {
        expect(pieceMigrationsCheck.destinationOf({ step: step({ pieceVersion: '0.7.10' }), moves: [move({ from: '>=0.7.0 <0.7.10', to: '0.7.10' })] })).toBeNull()
        expect(pieceMigrationsCheck.destinationOf({ step: step({ pieceName: '@activepieces/piece-jira' }), moves: [move({ from: '0.7.9', to: '0.7.10' })] })).toBeNull()
        expect(pieceMigrationsCheck.destinationOf({ step: step({}), moves: [move({ from: '0.7.9', to: '0.7.10', actions: ['upload_file'] })] })).toBeNull()
        expect(pieceMigrationsCheck.destinationOf({ step: step({ kind: 'trigger', operationName: 'upload_file' }), moves: [move({ from: '0.7.9', to: '0.7.10', actions: ['upload_file'] })] })).toBeNull()
    })

    it('matches only the declared actions when a move lists them', () => {
        expect(pieceMigrationsCheck.destinationOf({ step: step({ operationName: 'upload_file' }), moves: [move({ from: '0.7.9', to: '0.7.10', actions: ['upload_file'] })] })).toEqual({ to: '0.7.10', release: '0.97.0' })
    })

    it('chains moves from several releases in order and reports the last release that moves the step', () => {
        const moves = [move({ from: '0.7.9', to: '0.7.10', release: '0.96.0' }), move({ from: '0.7.10', to: '0.8.0', release: '0.97.0' })]
        expect(pieceMigrationsCheck.destinationOf({ step: step({ pieceVersion: '0.7.9' }), moves })).toEqual({ to: '0.8.0', release: '0.97.0' })
        expect(pieceMigrationsCheck.destinationOf({ step: step({ pieceVersion: '0.7.10' }), moves })).toEqual({ to: '0.8.0', release: '0.97.0' })
    })

    it('reads a pinned version written with a range prefix', () => {
        expect(pieceMigrationsCheck.destinationOf({ step: step({ pieceVersion: '~0.7.9' }), moves: [move({ from: '0.7.9', to: '0.7.10' })] })).toEqual({ to: '0.7.10', release: '0.97.0' })
        expect(pieceMigrationsCheck.destinationOf({ step: step({ pieceVersion: 'latest' }), moves: [move({ from: '0.7.9', to: '0.7.10' })] })).toBeNull()
    })

    it('lists a step once when its published and draft versions land in the same move', () => {
        const moved = [
            { step: step({ pieceVersion: '0.7.8' }), to: '0.7.10', release: '0.97.0' },
            { step: step({ pieceVersion: '0.7.9', state: UpgradePieceMoveState.DRAFT }), to: '0.7.10', release: '0.97.0' },
        ]
        const pieceMoves = pieceMigrationsCheck.pieceMovesOf({ moved, catalogue: catalogue({ installed: ['0.7.10'] }) })
        expect(pieceMoves.stepCount).toBe(1)
        expect(pieceMoves.groups.map((group) => [group.from, group.to, group.stepCount, group.steps.map((listed) => listed.states)])).toEqual([
            ['0.7.8', '0.7.10', 1, [[UpgradePieceMoveState.PUBLISHED, UpgradePieceMoveState.DRAFT]]],
        ])
    })

    it('lists a step under both moves when its draft moves somewhere else, counts it once, and blocks on the draft\'s missing target', () => {
        const moved = [
            { step: step({ pieceVersion: '0.7.9' }), to: '0.7.10', release: '0.97.0' },
            { step: step({ pieceVersion: '0.8.0', state: UpgradePieceMoveState.DRAFT }), to: '0.8.1', release: '0.97.0' },
        ]
        const pieceMoves = pieceMigrationsCheck.pieceMovesOf({ moved, catalogue: catalogue({ installed: ['0.7.10'] }) })
        expect(pieceMoves).toMatchObject({ stepCount: 1, flowCount: 1 })
        expect(pieceMoves.groups.map((group) => [group.from, group.to, group.targetInCatalogue, group.stepCount, group.steps.map((listed) => listed.states)])).toEqual([
            ['0.8.0', '0.8.1', false, 1, [[UpgradePieceMoveState.DRAFT]]],
            ['0.7.9', '0.7.10', true, 1, [[UpgradePieceMoveState.PUBLISHED]]],
        ])
    })

    it('counts every step in a group but lists at most the cap', () => {
        const moved = Array.from({ length: pieceMigrationsCheck.MAX_STEPS_PER_GROUP + 5 }, (_, i) => ({ step: step({ stepName: `step_${i}` }), to: '0.7.10', release: '0.97.0' }))
        const [group] = pieceMigrationsCheck.pieceMovesOf({ moved, catalogue: catalogue({ installed: ['0.7.10'] }) }).groups
        expect(group.stepCount).toBe(pieceMigrationsCheck.MAX_STEPS_PER_GROUP + 5)
        expect(group.steps).toHaveLength(pieceMigrationsCheck.MAX_STEPS_PER_GROUP)
    })
})

function catalogue({ installed }: { installed: string[] }): Catalogue {
    return { installed: new Set(installed.map((version) => `${DRIVE}@${version}`)), displayNames: new Map([[DRIVE, 'Google Drive']]) }
}

function step({ pieceName = DRIVE, pieceVersion = '0.7.9', kind = 'action', operationName = 'create_file', stepName = 'step_1', state = UpgradePieceMoveState.PUBLISHED }: Partial<PieceStep>): PieceStep {
    return {
        kind,
        pieceName,
        pieceVersion,
        operationName,
        flowId: 'flow',
        flowName: 'Invoices',
        projectId: 'project',
        stepName,
        stepDisplayName: 'Upload invoice',
        state,
    }
}

function move({ from, to, actions, release = '0.97.0' }: { from: string, to: string, actions?: string[], release?: string }) {
    return { piece: DRIVE, from, to, release, ...(actions === undefined ? {} : { actions }) }
}

const DRIVE = '@activepieces/piece-google-drive'
