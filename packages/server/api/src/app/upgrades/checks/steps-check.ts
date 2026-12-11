import { FlowActionType, flowStructureUtil, FlowTriggerType, Step } from '@activepieces/core-execution'
import { isNil } from '@activepieces/core-utils'
import { UpgradeStepsCheck } from '@activepieces/shared'
import semver from 'semver'
import { flowVersionWalker, WalkedFlowVersion } from './flow-version-walker'
import { UpgradeCheckMatch } from './upgrade-check-types'
import { WalkedStepMatch, walkedStepMatches } from './walked-step-matches'

async function evaluate({ check, platformId }: { check: UpgradeStepsCheck, platformId: string }): Promise<UpgradeCheckMatch[]> {
    if (isNil(semver.validRange(check.versionRange))) {
        throw new Error(`versionRange "${check.versionRange}" is not a semver range`)
    }
    const found: WalkedStepMatch[] = []
    for await (const batch of flowVersionWalker.walk({ platformId })) {
        found.push(...batch.flatMap((walked) => matchesIn({ check, walked })))
    }
    return walkedStepMatches.merge({ matches: found })
}

function matchesIn({ check, walked }: { check: UpgradeStepsCheck, walked: WalkedFlowVersion }): WalkedStepMatch[] {
    return flowStructureUtil.getAllSteps(walked.version.trigger)
        .flatMap((step) => {
            const piece = pieceOf({ step })
            if (isNil(piece) || piece.pieceName !== check.pieceName || !nameMatches({ check, piece }) || !versionMatches({ pieceVersion: piece.pieceVersion, range: check.versionRange })) {
                return []
            }
            return [{
                walked,
                stepName: step.name,
                pieceName: piece.pieceName,
                description: `Step "${step.displayName}" uses ${piece.pieceName} ${piece.pieceVersion}${isNil(piece.name) ? '' : ` (${piece.name})`}`,
            }]
        })
}

function pieceOf({ step }: { step: Step }): StepPiece | null {
    if (step.type === FlowActionType.PIECE) {
        return { kind: 'action', pieceName: step.settings.pieceName, pieceVersion: step.settings.pieceVersion, name: step.settings.actionName }
    }
    if (step.type === FlowTriggerType.PIECE) {
        return { kind: 'trigger', pieceName: step.settings.pieceName, pieceVersion: step.settings.pieceVersion, name: step.settings.triggerName }
    }
    return null
}

function nameMatches({ check, piece }: { check: UpgradeStepsCheck, piece: StepPiece }): boolean {
    if (isNil(check.actions) && isNil(check.triggers)) {
        return true
    }
    const names = piece.kind === 'action' ? check.actions : check.triggers
    return !isNil(names) && !isNil(piece.name) && names.includes(piece.name)
}

function versionMatches({ pieceVersion, range }: { pieceVersion: string, range: string }): boolean {
    if (isNil(semver.validRange(pieceVersion))) {
        return false
    }
    return semver.intersects(pieceVersion, range)
}

export const stepsCheck = { evaluate }

type StepPiece = {
    kind: 'action' | 'trigger'
    pieceName: string
    pieceVersion: string
    name: string | undefined
}
