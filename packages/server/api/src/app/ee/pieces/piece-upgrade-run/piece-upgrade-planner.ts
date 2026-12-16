import { isNil, partition, PlatformId, ProjectId, unique } from '@activepieces/core-utils'
import {
    Flow,
    FlowActionType,
    FlowOperationStatus,
    flowPieceUtil,
    flowStructureUtil,
    FlowTriggerType,
    FlowVersion,
    PieceAction,
    PieceTrigger,
    PieceUpgradeFlowVerdict,
    PieceUpgradeIssueKind,
    PieceUpgradePreview,
    PieceUpgradeStep,
    PieceUpgradeStepIssue,
    Step,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import semver from 'semver'
import { In } from 'typeorm'
import { flowRepo } from '../../../flows/flow/flow.repo'
import { flowVersionMigrationService } from '../../../flows/flow-version/flow-version-migration.service'
import { flowVersionValidationUtil, InvalidProp } from '../../../flows/flow-version/flow-version-validator-util'
import { flowVersionService } from '../../../flows/flow-version/flow-version.service'
import { pieceMetadataService } from '../../../pieces/metadata/piece-metadata-service'
import { projectRepo } from '../../../project/project-repo'
import { projectService } from '../../../project/project-service'

export const pieceUpgradePlanner = (log: FastifyBaseLogger) => ({
    async preview({ platformId, pieceName, targetVersion }: PreviewParams): Promise<PieceUpgradePreview> {
        await pieceMetadataService(log).getOrThrow({ platformId, name: pieceName, version: targetVersion })
        const candidates = await loadCandidateFlows({ platformId, pieceName, log })
        const planned = await Promise.all(candidates.map(async (candidate) => ({
            candidate,
            plan: await this.planFlow({ platformId, pieceName, versions: candidate.versions, targetFor: pieceUpgradeTargets.upgradeTo(targetVersion) }),
        })))
        const toUpgrade = planned.filter(({ plan }) => plan.steps.length > 0)
        const projectNames = await loadProjectNames({ projectIds: unique(toUpgrade.map(({ candidate }) => candidate.flow.projectId)) })
        return {
            targetVersion,
            alreadyUpToDate: planned.length - toUpgrade.length,
            flows: toUpgrade.map(({ candidate, plan }) => ({
                flowId: candidate.flow.id,
                flowName: candidate.displayName,
                projectId: candidate.flow.projectId,
                projectName: projectNames.get(candidate.flow.projectId) ?? '',
                status: candidate.flow.status,
                published: !isNil(candidate.flow.publishedVersionId),
                steps: plan.steps,
                crossesMinorOrMajor: plan.crossesMinorOrMajor,
                verdict: plan.reasons.length > 0 ? PieceUpgradeFlowVerdict.SKIP : PieceUpgradeFlowVerdict.UPGRADE,
                reasons: plan.reasons,
            })),
        }
    },

    async planFlow({ platformId, pieceName, versions, targetFor }: PlanFlowParams): Promise<FlowUpgradePlan> {
        const versionPlans = await Promise.all(versions.map((flowVersion) => planVersion({ platformId, pieceName, flowVersion, targetFor, log })))
        return {
            steps: uniqueBy({ items: versionPlans.flatMap((plan) => plan.steps), key: (step) => `${step.stepName}@${step.fromVersion}` }),
            reasons: uniqueBy({ items: versionPlans.flatMap((plan) => plan.reasons), key: (reason) => `${reason.stepName}:${reason.kind}:${reason.fields.join(',')}` }),
            crossesMinorOrMajor: versionPlans.some((plan) => plan.crossesMinorOrMajor),
            bumpedVersions: versionPlans.flatMap((plan) => isNil(plan.bumped) ? [] : [plan.bumped]),
        }
    },
})

async function planVersion({ platformId, pieceName, flowVersion, targetFor, log }: PlanVersionParams): Promise<VersionPlan> {
    const moves = flowStructureUtil.getAllSteps(flowVersion.trigger)
        .filter((step): step is PieceAction | PieceTrigger => isPieceStepOf({ step, pieceName }))
        .flatMap((step) => {
            const fromVersion = flowPieceUtil.getExactVersion(step.settings.pieceVersion)
            const toVersion = targetFor({ stepName: step.name, fromVersion })
            return isNil(toVersion) ? [] : [{ step, fromVersion, toVersion }]
        })
    if (moves.length === 0) {
        return { steps: [], reasons: [], crossesMinorOrMajor: false, bumped: null }
    }
    const checked = await Promise.all(moves.map(async (move) => ({
        ...move,
        validation: await flowVersionValidationUtil(log).validatePieceStep({ platformId, step: withPieceVersion({ step: move.step, pieceVersion: move.toVersion }) }),
    })))
    const bumpedSteps = new Map<string, Step>(checked.map(({ step, toVersion, validation }) => [
        step.name,
        withPieceVersion({ step: { ...step, valid: validation.valid }, pieceVersion: toVersion, input: validation.input }),
    ]))
    return {
        steps: checked.map(({ step, fromVersion }) => ({ stepName: step.name, fromVersion })),
        reasons: checked.flatMap(({ step, validation }) => breakReasons({ step, validation })),
        crossesMinorOrMajor: checked.some(({ fromVersion, toVersion }) => crossesMinorOrMajor({ fromVersion, toVersion })),
        bumped: flowStructureUtil.transferFlow<Step>(flowVersion, (step) => bumpedSteps.get(step.name) ?? step),
    }
}

async function loadCandidateFlows({ platformId, pieceName, log }: LoadCandidateFlowsParams): Promise<CandidateFlow[]> {
    const projectIds = await projectService(log).getProjectIdsByPlatform(platformId)
    const versions = await flowVersionService(log).listPublishedOrLatestUsingPiece({ projectIds, pieceName })
    const flowIds = unique(versions.map((flowVersion) => flowVersion.flowId))
    if (flowIds.length === 0) {
        return []
    }
    const flows = await flowRepo().findBy({ id: In(flowIds), projectId: In(projectIds) })
    const migrated = await Promise.all(versions.map((flowVersion) => flowVersionMigrationService(log).migrate(flowVersion, undefined, platformId)))
    return flows
        .filter((flow) => flow.operationStatus !== FlowOperationStatus.DELETING)
        .map((flow) => {
            const flowVersions = migrated.filter((flowVersion) => flowVersion.flowId === flow.id)
            const newest = flowVersions.find((flowVersion) => flowVersion.id !== flow.publishedVersionId) ?? flowVersions[0]
            return { flow, versions: flowVersions, displayName: newest.displayName }
        })
}

async function loadProjectNames({ projectIds }: { projectIds: ProjectId[] }): Promise<Map<ProjectId, string>> {
    if (projectIds.length === 0) {
        return new Map()
    }
    const projects = await projectRepo().find({ where: { id: In(projectIds) }, select: { id: true, displayName: true } })
    return new Map(projects.map((project) => [project.id, project.displayName]))
}

function isPieceStepOf({ step, pieceName }: { step: Step, pieceName: string }): boolean {
    return (step.type === FlowActionType.PIECE || step.type === FlowTriggerType.PIECE) && step.settings.pieceName === pieceName
}

function withPieceVersion({ step, pieceVersion, input }: WithPieceVersionParams): PieceAction | PieceTrigger {
    if (step.type === FlowActionType.PIECE) {
        return { ...step, settings: { ...step.settings, pieceVersion, input: input ?? step.settings.input } }
    }
    return { ...step, settings: { ...step.settings, pieceVersion, input: input ?? step.settings.input } }
}

function breakReasons({ step, validation }: BreakReasonsParams): PieceUpgradeStepIssue[] {
    if (validation.stepMissing) {
        const kind = step.type === FlowActionType.PIECE ? PieceUpgradeIssueKind.ACTION_REMOVED : PieceUpgradeIssueKind.TRIGGER_REMOVED
        return [toIssue({ step, kind, fields: [] })]
    }
    if (!step.valid || validation.valid) {
        return []
    }
    if (validation.invalidProps.length === 0) {
        return [toIssue({ step, kind: PieceUpgradeIssueKind.INVALID_SETTINGS, fields: [] })]
    }
    const [connection, fields] = partition(validation.invalidProps, (prop) => prop.key === 'auth')
    const [empty, invalid] = partition(fields, (prop) => prop.missing)
    return [
        ...(connection.length > 0 ? [toIssue({ step, kind: PieceUpgradeIssueKind.CONNECTION_REQUIRED, fields: [] })] : []),
        ...(empty.length > 0 ? [toIssue({ step, kind: PieceUpgradeIssueKind.REQUIRED_FIELDS_EMPTY, fields: empty.map((prop) => prop.displayName) })] : []),
        ...(invalid.length > 0 ? [toIssue({ step, kind: PieceUpgradeIssueKind.INVALID_FIELDS, fields: invalid.map((prop) => prop.displayName) })] : []),
    ]
}

function toIssue({ step, kind, fields }: { step: PieceAction | PieceTrigger, kind: PieceUpgradeIssueKind, fields: string[] }): PieceUpgradeStepIssue {
    return { stepName: step.name, stepDisplayName: step.displayName, kind, fields }
}

function crossesMinorOrMajor({ fromVersion, toVersion }: { fromVersion: string, toVersion: string }): boolean {
    return semver.major(fromVersion) !== semver.major(toVersion) || semver.minor(fromVersion) !== semver.minor(toVersion)
}

function upgradeTo(targetVersion: string): StepTarget {
    return ({ fromVersion }) => !isNil(semver.valid(fromVersion)) && semver.lt(fromVersion, targetVersion) ? targetVersion : null
}

function revertTo({ targetVersion, steps }: RevertToParams): StepTarget {
    return ({ stepName, fromVersion }) => fromVersion === targetVersion
        ? steps.find((step) => step.stepName === stepName)?.fromVersion ?? null
        : null
}

function uniqueBy<T>({ items, key }: { items: T[], key: (item: T) => string }): T[] {
    return [...new Map(items.map((item) => [key(item), item])).values()]
}

export const pieceUpgradeTargets = {
    upgradeTo,
    revertTo,
}

type RevertToParams = {
    targetVersion: string
    steps: PieceUpgradeStep[]
}

export type StepTarget = (step: { stepName: string, fromVersion: string }) => string | null

type PreviewParams = {
    platformId: PlatformId
    pieceName: string
    targetVersion: string
}

type PlanFlowParams = {
    platformId: PlatformId
    pieceName: string
    versions: FlowVersion[]
    targetFor: StepTarget
}

type PlanVersionParams = Omit<PlanFlowParams, 'versions'> & {
    flowVersion: FlowVersion
    log: FastifyBaseLogger
}

type VersionPlan = {
    steps: PieceUpgradeStep[]
    reasons: PieceUpgradeStepIssue[]
    crossesMinorOrMajor: boolean
    bumped: FlowVersion | null
}

type LoadCandidateFlowsParams = {
    platformId: PlatformId
    pieceName: string
    log: FastifyBaseLogger
}

type CandidateFlow = {
    flow: Flow
    versions: FlowVersion[]
    displayName: string
}

type WithPieceVersionParams = {
    step: PieceAction | PieceTrigger
    pieceVersion: string
    input?: Record<string, unknown>
}

type BreakReasonsParams = {
    step: PieceAction | PieceTrigger
    validation: { valid: boolean, stepMissing: boolean, invalidProps: InvalidProp[] }
}

export type FlowUpgradePlan = {
    steps: PieceUpgradeStep[]
    reasons: PieceUpgradeStepIssue[]
    crossesMinorOrMajor: boolean
    bumpedVersions: FlowVersion[]
}
