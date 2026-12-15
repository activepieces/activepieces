import { FlowActionType, flowStructureUtil, FlowTriggerType, Step } from '@activepieces/core-execution'
import { isNil } from '@activepieces/core-utils'
import {
    BreakingChangeImpact,
    BuiltInUpgradeCheckId,
    ReleaseFeedEntry,
    UpgradeFinding,
    UpgradeFindingLevel,
    UpgradePieceMoveGroup,
    UpgradePieceMoveState,
    UpgradePieceMoves,
    UpgradeReportItem,
    UpgradeReportItemStatus,
} from '@activepieces/shared'
import semver from 'semver'
import { pieceRepos } from '../../pieces/metadata/piece-metadata-service'
import { BuiltInUpgradeCheckParams } from '../built-in-checks'
import { flowVersionWalker, WalkedFlowVersion } from '../checks/flow-version-walker'

async function run({ platformId, target, entries, pieceSteps }: BuiltInUpgradeCheckParams): Promise<UpgradeReportItem[]> {
    const moves = movesOf({ entries })
    if (moves.length === 0) {
        return []
    }
    const pieces = new Set(moves.map((move) => move.piece))
    const scanned = await (pieceSteps ?? scanOnce({ platformId, entries }))()
    const moved = scanned.filter((step) => pieces.has(step.pieceName)).flatMap((step) => {
        const result = destinationOf({ step, moves })
        return isNil(result) ? [] : [{ step, ...result }]
    })
    const catalogue = await catalogueOf({ platformId, pieces: [...pieces].sort() })
    return [itemFor({ target, pieceMoves: pieceMovesOf({ moved, catalogue }) })]
}

function pieceMovesOf({ moved, catalogue }: { moved: MovedStep[], catalogue: Catalogue }): UpgradePieceMoves {
    const groups = groupsOf({ moved: sameMoveOnce({ moved }), catalogue })
    return {
        stepCount: groupBy({ items: moved, keyOf: stepKey }).size,
        flowCount: new Set(moved.map((entry) => entry.step.flowId)).size,
        groups,
    }
}

function scanOnce({ platformId, entries }: { platformId: string, entries: ReleaseFeedEntry[] }): PieceStepScan {
    let scan: Promise<PieceStep[]> | null = null
    return () => {
        if (isNil(scan)) {
            scan = stepsUsing({ platformId, pieces: new Set(movesOf({ entries }).map((move) => move.piece)) })
        }
        return scan
    }
}

function sameMoveOnce({ moved }: { moved: MovedStep[] }): MovedStep[] {
    return [...groupBy({ items: moved, keyOf: stepKey }).values()].flatMap((entries) => {
        if (new Set(entries.map((entry) => entry.to)).size > 1) {
            return entries
        }
        const primary = entries.find((entry) => entry.step.state === UpgradePieceMoveState.PUBLISHED) ?? entries[0]
        return entries.map((entry) => ({ ...entry, step: { ...entry.step, pieceVersion: primary.step.pieceVersion }, release: primary.release }))
    })
}

function movesOf({ entries }: { entries: ReleaseFeedEntry[] }): ReleaseMove[] {
    return entries.flatMap((entry) => entry.pieceMigrations
        .filter((move) => !isNil(semver.validRange(move.from)) && !isNil(semver.valid(move.to)))
        .map((move) => ({ ...move, release: entry.tag })))
}

function destinationOf({ step, moves }: { step: PieceStep, moves: ReleaseMove[] }): { to: string, release: string } | null {
    const start = exactVersion({ version: step.pieceVersion })
    if (isNil(start)) {
        return null
    }
    const end = moves.reduce<{ version: string, release: string | null }>((current, move) => movesStep({ step, move, version: current.version }) ? { version: move.to, release: move.release } : current, { version: start, release: null })
    return isNil(end.release) || end.version === start ? null : { to: end.version, release: end.release }
}

function movesStep({ step, move, version }: { step: PieceStep, move: ReleaseMove, version: string }): boolean {
    if (move.piece !== step.pieceName || !semver.satisfies(version, move.from)) {
        return false
    }
    return isNil(move.actions) || (step.kind === 'action' && !isNil(step.operationName) && move.actions.includes(step.operationName))
}

function exactVersion({ version }: { version: string }): string | null {
    return semver.valid(version) ?? semver.coerce(version)?.version ?? null
}

async function stepsUsing({ platformId, pieces }: { platformId: string, pieces: Set<string> }): Promise<PieceStep[]> {
    const found: PieceStep[] = []
    for await (const batch of flowVersionWalker.walk({ platformId })) {
        found.push(...batch.flatMap((walked) => pieceStepsIn({ walked, pieces })))
    }
    return found
}

function pieceStepsIn({ walked, pieces }: { walked: WalkedFlowVersion, pieces: Set<string> }): PieceStep[] {
    return flowStructureUtil.getAllSteps(walked.version.trigger).flatMap((step) => {
        const piece = pieceOf({ step })
        if (isNil(piece) || !pieces.has(piece.pieceName)) {
            return []
        }
        return [{
            ...piece,
            flowId: walked.flowId,
            flowName: walked.version.displayName,
            projectId: walked.projectId,
            stepName: step.name,
            stepDisplayName: step.displayName,
            state: walked.state === 'published' ? UpgradePieceMoveState.PUBLISHED : UpgradePieceMoveState.DRAFT,
        }]
    })
}

function pieceOf({ step }: { step: Step }): Pick<PieceStep, 'kind' | 'pieceName' | 'pieceVersion' | 'operationName'> | null {
    if (step.type === FlowActionType.PIECE) {
        return { kind: 'action', pieceName: step.settings.pieceName, pieceVersion: step.settings.pieceVersion, operationName: step.settings.actionName }
    }
    if (step.type === FlowTriggerType.PIECE) {
        return { kind: 'trigger', pieceName: step.settings.pieceName, pieceVersion: step.settings.pieceVersion, operationName: step.settings.triggerName }
    }
    return null
}

async function catalogueOf({ platformId, pieces }: { platformId: string, pieces: string[] }): Promise<Catalogue> {
    const rows = await pieceRepos()
        .createQueryBuilder('piece')
        .select('piece.name', 'name')
        .addSelect('piece.version', 'version')
        .addSelect('piece."displayName"', 'displayName')
        .where('piece.name IN (:...pieces)', { pieces })
        .andWhere('(piece."platformId" IS NULL OR piece."platformId" = :platformId)', { platformId })
        .getRawMany<CatalogueRow>()
    return {
        installed: new Set(rows.map((row) => catalogueKey({ piece: row.name, version: row.version }))),
        displayNames: new Map(rows.map((row) => [row.name, row.displayName])),
    }
}

function groupsOf({ moved, catalogue }: { moved: MovedStep[], catalogue: Catalogue }): UpgradePieceMoveGroup[] {
    const byGroup = groupBy({ items: moved, keyOf: (entry) => `${entry.step.pieceName} ${exactVersion({ version: entry.step.pieceVersion })} ${entry.to}` })
    return [...byGroup.values()]
        .map((group) => groupFor({ group, catalogue }))
        .sort((a, b) => Number(a.targetInCatalogue) - Number(b.targetInCatalogue) || b.stepCount - a.stepCount || a.piece.localeCompare(b.piece) || semver.compare(a.from, b.from))
}

function groupFor({ group, catalogue }: { group: MovedStep[], catalogue: Catalogue }): UpgradePieceMoveGroup {
    const [first] = group
    const bySteps = groupBy({ items: group, keyOf: (entry) => `${entry.step.flowId} ${entry.step.stepName}` })
    const steps = [...bySteps.values()].map((entries) => {
        const [step] = entries.map((entry) => entry.step)
        return {
            flowId: step.flowId,
            flowName: step.flowName,
            ...(isNil(step.projectId) ? {} : { projectId: step.projectId }),
            stepName: step.stepName,
            stepDisplayName: step.stepDisplayName,
            states: STATE_ORDER.filter((state) => entries.some((entry) => entry.step.state === state)),
        }
    }).sort((a, b) => a.flowName.localeCompare(b.flowName) || a.flowId.localeCompare(b.flowId) || a.stepName.localeCompare(b.stepName))
    const pieceDisplayName = catalogue.displayNames.get(first.step.pieceName)
    return {
        piece: first.step.pieceName,
        ...(isNil(pieceDisplayName) ? {} : { pieceDisplayName }),
        from: exactVersion({ version: first.step.pieceVersion }) ?? first.step.pieceVersion,
        to: first.to,
        release: first.release,
        targetInCatalogue: catalogue.installed.has(catalogueKey({ piece: first.step.pieceName, version: first.to })),
        stepCount: steps.length,
        flowCount: new Set(steps.map((step) => step.flowId)).size,
        steps: steps.slice(0, MAX_STEPS_PER_GROUP),
    }
}

function itemFor({ target, pieceMoves }: { target: string, pieceMoves: UpgradePieceMoves }): UpgradeReportItem {
    const { stepCount, groups } = pieceMoves
    const blocks = groups.some((group) => !group.targetInCatalogue)
    const base = {
        noteId: BuiltInUpgradeCheckId.PIECE_MIGRATIONS,
        release: target,
        title: `Piece migrations: ${stepCount} ${stepCount === 1 ? 'step moves to a newer piece version' : 'steps move to newer piece versions'}`,
        impact: blocks ? BreakingChangeImpact.BLOCKS_UPGRADE : BreakingChangeImpact.BEHAVIOR_CHANGES,
        pieceMoves,
    }
    if (groups.length === 0) {
        return { ...base, status: UpgradeReportItemStatus.PASS, findings: [] }
    }
    return { ...base, status: UpgradeReportItemStatus.AFFECTED, findings: groups.map((group) => findingFor({ group })) }
}

function findingFor({ group }: { group: UpgradePieceMoveGroup }): UpgradeFinding {
    const moves = `${group.stepCount} ${group.stepCount === 1 ? 'step' : 'steps'} in ${group.flowCount} ${group.flowCount === 1 ? 'flow' : 'flows'} move from ${group.pieceDisplayName ?? group.piece} ${group.from} to ${group.to}`
    return {
        noteId: BuiltInUpgradeCheckId.PIECE_MIGRATIONS,
        checkId: BuiltInUpgradeCheckId.PIECE_MIGRATIONS,
        impact: group.targetInCatalogue ? BreakingChangeImpact.BEHAVIOR_CHANGES : BreakingChangeImpact.BLOCKS_UPGRADE,
        level: UpgradeFindingLevel.AFFECTED,
        subject: { pieceName: group.piece },
        detail: group.targetInCatalogue ? moves : `${moves}, which is not in this instance's piece catalogue, so run piece sync before upgrading`,
    }
}

function stepKey(entry: MovedStep): string {
    return `${entry.step.flowId} ${entry.step.stepName} ${entry.step.pieceName}`
}

function groupBy<T>({ items, keyOf }: { items: T[], keyOf: (item: T) => string }): Map<string, T[]> {
    const groups = new Map<string, T[]>()
    for (const item of items) {
        const key = keyOf(item)
        const group = groups.get(key)
        if (isNil(group)) {
            groups.set(key, [item])
        }
        else {
            group.push(item)
        }
    }
    return groups
}

function catalogueKey({ piece, version }: { piece: string, version: string }): string {
    return `${piece}@${version}`
}

const MAX_STEPS_PER_GROUP = 100

const STATE_ORDER = [UpgradePieceMoveState.PUBLISHED, UpgradePieceMoveState.DRAFT]

export const pieceMigrationsCheck = { id: BuiltInUpgradeCheckId.PIECE_MIGRATIONS, run, scanOnce, destinationOf, pieceMovesOf, MAX_STEPS_PER_GROUP }

export type PieceStepScan = () => Promise<PieceStep[]>

export type PieceStep = {
    kind: 'action' | 'trigger'
    pieceName: string
    pieceVersion: string
    operationName: string | undefined
    flowId: string
    flowName: string
    projectId: string | null
    stepName: string
    stepDisplayName: string
    state: UpgradePieceMoveState
}

type ReleaseMove = ReleaseFeedEntry['pieceMigrations'][number] & {
    release: string
}

export type MovedStep = {
    step: PieceStep
    to: string
    release: string
}

export type Catalogue = {
    installed: Set<string>
    displayNames: Map<string, string>
}

type CatalogueRow = {
    name: string
    version: string
    displayName: string
}
