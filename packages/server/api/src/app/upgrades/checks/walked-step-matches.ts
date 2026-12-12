import { WalkedFlowVersion } from './flow-version-walker'
import { UpgradeCheckMatch } from './upgrade-check-types'

function merge({ matches }: { matches: WalkedStepMatch[] }): UpgradeCheckMatch[] {
    const byStep = new Map<string, WalkedStepMatch[]>()
    for (const match of matches) {
        const key = `${match.walked.flowId}:${match.stepName}`
        byStep.set(key, [...(byStep.get(key) ?? []), match])
    }
    return [...byStep.values()].map((group) => {
        const [first] = group
        const states = [...new Set(group.map((match) => match.walked.state))].sort().reverse()
        return {
            subject: {
                flowId: first.walked.flowId,
                stepName: first.stepName,
                ...(first.walked.projectId === null ? {} : { projectId: first.walked.projectId }),
                ...(first.pieceName === undefined ? {} : { pieceName: first.pieceName }),
            },
            detail: `${first.description} in flow "${first.walked.version.displayName}", ${states.join(' and ')} version`,
        }
    })
}

export const walkedStepMatches = { merge }

export type WalkedStepMatch = {
    walked: WalkedFlowVersion
    stepName: string
    pieceName: string | undefined
    description: string
}
