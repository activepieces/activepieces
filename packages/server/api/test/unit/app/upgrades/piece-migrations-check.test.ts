import { UpgradePieceMoveState } from '@activepieces/shared'
import { pieceMigrationsCheck, PieceStep } from '../../../../src/app/upgrades/built-in/piece-migrations-check'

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
})

function step({ pieceName = DRIVE, pieceVersion = '0.7.9', kind = 'action', operationName = 'create_file' }: Partial<PieceStep>): PieceStep {
    return {
        kind,
        pieceName,
        pieceVersion,
        operationName,
        flowId: 'flow',
        flowName: 'Invoices',
        projectId: 'project',
        stepName: 'step_1',
        stepDisplayName: 'Upload invoice',
        state: UpgradePieceMoveState.PUBLISHED,
    }
}

function move({ from, to, actions, release = '0.97.0' }: { from: string, to: string, actions?: string[], release?: string }) {
    return { piece: DRIVE, from, to, release, ...(actions === undefined ? {} : { actions }) }
}

const DRIVE = '@activepieces/piece-google-drive'
