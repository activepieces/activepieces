import { FlowActionType, flowStructureUtil } from '@activepieces/core-execution'
import { UpgradeCheckCodeRuntime, UpgradeCodeCheck } from '@activepieces/shared'
import { flowVersionWalker, WalkedFlowVersion } from './flow-version-walker'
import { UpgradeCheckMatch } from './upgrade-check-types'
import { WalkedStepMatch, walkedStepMatches } from './walked-step-matches'

async function evaluate({ check, platformId }: { check: UpgradeCodeCheck, platformId: string }): Promise<UpgradeCheckMatch[]> {
    const pattern = new RegExp(check.pattern, check.ignoreCase === true ? 'i' : '')
    const found: WalkedStepMatch[] = []
    for await (const batch of flowVersionWalker.walk({ platformId })) {
        found.push(...batch.flatMap((walked) => matchesIn({ check, pattern, walked })))
    }
    return walkedStepMatches.merge({ matches: found })
}

function matchesIn({ check, pattern, walked }: { check: UpgradeCodeCheck, pattern: RegExp, walked: WalkedFlowVersion }): WalkedStepMatch[] {
    return flowStructureUtil.getAllSteps(walked.version.trigger).flatMap((step) => {
        if (step.type !== FlowActionType.CODE) {
            return []
        }
        const runtime = step.settings.useDeno === false ? UpgradeCheckCodeRuntime.NODE : UpgradeCheckCodeRuntime.DENO
        if ((check.runtime !== undefined && check.runtime !== runtime) || !pattern.test(step.settings.sourceCode.code)) {
            return []
        }
        return [{ walked, stepName: step.name, pieceName: undefined, description: `Code step "${step.displayName}" (${runtime})` }]
    })
}

export const codeCheck = { evaluate }
