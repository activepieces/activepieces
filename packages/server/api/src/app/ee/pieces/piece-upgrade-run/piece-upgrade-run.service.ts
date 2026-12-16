import { ActivepiecesError, apId, ErrorCode, friendlyPieceErrorMessage, isNil, omit, PlatformId, SeekPage, tryCatch, UserId } from '@activepieces/core-utils'
import { apDayjs } from '@activepieces/server-utils'
import {
    Flow,
    FlowOperationRequest,
    FlowOperationStatus,
    FlowOperationType,
    FlowStatus,
    FlowVersion,
    PieceUpgradeFlowOutcome,
    PieceUpgradeFlowResult,
    PieceUpgradeFlowVerdict,
    PieceUpgradeRun,
    PieceUpgradeRunStatus,
    PieceUpgradeRunSummary,
    PieceUpgradeRunType,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { In } from 'typeorm'
import { repoFactory } from '../../../core/db/repo-factory'
import { distributedLock } from '../../../database/redis-connections'
import { flowRepo } from '../../../flows/flow/flow.repo'
import { flowService } from '../../../flows/flow/flow.service'
import { buildPaginator } from '../../../helper/pagination/build-paginator'
import { paginationHelper } from '../../../helper/pagination/pagination-utils'
import { SystemJobData, systemJobIds, SystemJobName } from '../../../helper/system-jobs/common'
import { systemJobsSchedule } from '../../../helper/system-jobs/system-job'
import { FlowUpgradePlan, pieceUpgradePlanner, pieceUpgradeTargets, StepTarget } from './piece-upgrade-planner'
import { PieceUpgradeRunEntity } from './piece-upgrade-run.entity'

const pieceUpgradeRunRepo = repoFactory(PieceUpgradeRunEntity)

export const pieceUpgradeRunService = (log: FastifyBaseLogger) => ({
    async start({ platformId, userId, pieceName, targetVersion, flowIds }: StartParams): Promise<PieceUpgradeRun> {
        const preview = await pieceUpgradePlanner(log).preview({ platformId, pieceName, targetVersion })
        const results = preview.flows
            .filter((flow) => isNil(flowIds) || flowIds.includes(flow.flowId))
            .map((flow): PieceUpgradeFlowResult => ({
                flowId: flow.flowId,
                flowName: flow.flowName,
                projectId: flow.projectId,
                projectName: flow.projectName,
                flowStatus: flow.status,
                steps: flow.steps,
                outcome: flow.verdict === PieceUpgradeFlowVerdict.UPGRADE ? PieceUpgradeFlowOutcome.PENDING : PieceUpgradeFlowOutcome.SKIPPED,
                reasons: flow.reasons,
                error: null,
            }))
        if (results.length === 0) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'No flow uses an older version of this piece' },
            })
        }
        return createRun({ platformId, userId, pieceName, targetVersion, type: PieceUpgradeRunType.UPGRADE, revertOf: null, results, log })
    },

    async list({ platformId, pieceName, cursor, limit }: ListParams): Promise<SeekPage<PieceUpgradeRunSummary>> {
        const decodedCursor = paginationHelper.decodeCursor(cursor ?? null)
        const paginator = buildPaginator({
            entity: PieceUpgradeRunEntity,
            query: {
                limit: Math.min(limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE),
                order: 'DESC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const { data, cursor: newCursor } = await paginator.paginate(
            pieceUpgradeRunRepo().createQueryBuilder('piece_upgrade_run').where({ platformId, pieceName }),
        )
        const reverts = await pieceUpgradeRunRepo().find({
            select: { id: true, revertOf: true },
            where: { platformId, revertOf: In(data.map((run) => run.id)) },
        })
        const revertedBy = new Map(reverts.map((revert) => [revert.revertOf, revert.id]))
        return paginationHelper.createPage<PieceUpgradeRunSummary>(
            data.map((run) => toSummary({ ...run, revertedBy: revertedBy.get(run.id) ?? null })),
            newCursor,
        )
    },

    async getOneOrThrow({ id, platformId }: GetOneParams): Promise<PieceUpgradeRun> {
        const run = await pieceUpgradeRunRepo().findOneBy({ id, platformId })
        if (isNil(run)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'PieceUpgradeRun', entityId: id },
            })
        }
        const revert = await pieceUpgradeRunRepo().findOne({ select: { id: true }, where: { platformId, revertOf: id } })
        return { ...run, revertedBy: revert?.id ?? null }
    },

    async runHandler({ runId, platformId }: SystemJobData<SystemJobName.PIECE_UPGRADE_RUN>): Promise<void> {
        const run = await pieceUpgradeRunRepo().findOneBy({ id: runId, platformId })
        if (isNil(run) || run.status !== PieceUpgradeRunStatus.RUNNING) {
            return
        }
        const targetFor = targetForRun(run)
        let results = run.results
        for (const [index, result] of run.results.entries()) {
            if (result.outcome !== PieceUpgradeFlowOutcome.PENDING) {
                continue
            }
            const processed = await upgradeFlow({ run, result, targetFor, log })
            results = results.map((existing, position) => position === index ? processed : existing)
            await saveResults({ id: run.id, results, status: PieceUpgradeRunStatus.RUNNING })
        }
        await saveResults({ id: run.id, results, status: PieceUpgradeRunStatus.COMPLETED })
    },
})

async function createRun({ platformId, userId, pieceName, targetVersion, type, revertOf, results, log }: CreateRunParams): Promise<PieceUpgradeRun> {
    return distributedLock(log).runExclusive({
        key: `piece-upgrade-run-${platformId}-${pieceName}`,
        timeoutInSeconds: START_LOCK_TIMEOUT_SECONDS,
        fn: async () => {
            await assertNoRunInProgress({ platformId, pieceName, log })
            const hasPendingFlows = results.some((result) => result.outcome === PieceUpgradeFlowOutcome.PENDING)
            const run: StoredRun = {
                id: apId(),
                created: apDayjs().toISOString(),
                updated: apDayjs().toISOString(),
                platformId,
                pieceName,
                targetVersion,
                type,
                revertOf,
                createdBy: userId,
                status: hasPendingFlows ? PieceUpgradeRunStatus.RUNNING : PieceUpgradeRunStatus.COMPLETED,
                ...countOutcomes(results),
                results,
            }
            await pieceUpgradeRunRepo().insert(run)
            if (!hasPendingFlows) {
                return { ...run, revertedBy: null }
            }
            const { error } = await tryCatch(() => scheduleRun({ run, log }))
            if (!isNil(error)) {
                await saveResults({ id: run.id, results: stopPendingFlows(results), status: PieceUpgradeRunStatus.FAILED })
                throw error
            }
            return { ...run, revertedBy: null }
        },
    })
}

async function assertNoRunInProgress({ platformId, pieceName, log }: AssertNoRunInProgressParams): Promise<void> {
    const running = await pieceUpgradeRunRepo().findOneBy({ platformId, pieceName, status: PieceUpgradeRunStatus.RUNNING })
    if (isNil(running)) {
        return
    }
    const jobState = await systemJobsSchedule(log).getJobState(systemJobIds.pieceUpgradeRun({ runId: running.id }))
    if (ACTIVE_JOB_STATES.includes(jobState)) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: `An upgrade of ${pieceName} is already running` },
        })
    }
    log.warn({ pieceUpgradeRun: { id: running.id }, job: { state: jobState } }, '[pieceUpgradeRun#start] Marking a run whose job is gone as failed')
    await saveResults({ id: running.id, results: stopPendingFlows(running.results), status: PieceUpgradeRunStatus.FAILED })
}

async function scheduleRun({ run, log }: { run: StoredRun, log: FastifyBaseLogger }): Promise<void> {
    await systemJobsSchedule(log).upsertJob({
        job: {
            name: SystemJobName.PIECE_UPGRADE_RUN,
            data: { runId: run.id, platformId: run.platformId },
            jobId: systemJobIds.pieceUpgradeRun({ runId: run.id }),
        },
        schedule: {
            type: 'one-time',
            date: apDayjs(),
        },
        customConfig: {
            attempts: JOB_ATTEMPTS,
            backoff: { type: 'fixed', delay: JOB_RETRY_DELAY_MS },
        },
    })
}

async function upgradeFlow({ run, result, targetFor, log }: UpgradeFlowParams): Promise<PieceUpgradeFlowResult> {
    const flow = await flowRepo().findOneBy({ id: result.flowId, projectId: result.projectId })
    if (isNil(flow) || flow.operationStatus === FlowOperationStatus.DELETING) {
        return { ...result, outcome: PieceUpgradeFlowOutcome.SKIPPED, error: 'The flow was deleted' }
    }
    const { data, error } = await tryCatch(() => flowService(log).applyToDraftAndPublishedVersions<FlowUpgradePlan>({
        id: flow.id,
        projectId: flow.projectId,
        platformId: run.platformId,
        userId: run.createdBy ?? null,
        applyToPublishedVersion: true,
        auditExplanation: `Bulk piece upgrade to ${run.pieceName}@${run.targetVersion}`,
        buildOperations: async ({ latestVersion, publishedVersion }) => {
            const versions = isNil(publishedVersion) || publishedVersion.id === latestVersion.id ? [latestVersion] : [latestVersion, publishedVersion]
            const plan = await pieceUpgradePlanner(log).planFlow({ platformId: run.platformId, pieceName: run.pieceName, versions, targetFor })
            return { result: plan, operations: toOperations({ plan, latestVersion, publishedVersion }) }
        },
    }))
    if (error) {
        return { ...result, outcome: PieceUpgradeFlowOutcome.FAILED, error: describeError(error) }
    }
    const { result: plan, error: writeError } = data
    if (plan.reasons.length > 0) {
        return { ...result, steps: plan.steps, outcome: PieceUpgradeFlowOutcome.SKIPPED, reasons: plan.reasons }
    }
    if (plan.bumpedVersions.length === 0) {
        return finishInterruptedPublish({ run, result, flow, log })
    }
    if (!isNil(writeError)) {
        return { ...result, steps: plan.steps, outcome: PieceUpgradeFlowOutcome.FAILED, error: describeError(writeError) }
    }
    return { ...result, steps: plan.steps, outcome: PieceUpgradeFlowOutcome.UPGRADED }
}

async function finishInterruptedPublish({ run, result, flow, log }: FinishInterruptedPublishParams): Promise<PieceUpgradeFlowResult> {
    const leftDisabled = result.flowStatus === FlowStatus.ENABLED && flow.status === FlowStatus.DISABLED && !isNil(flow.publishedVersionId)
    if (!leftDisabled) {
        return { ...result, outcome: PieceUpgradeFlowOutcome.SKIPPED, error: 'Nothing left to change' }
    }
    const { error } = await tryCatch(() => flowService(log).update({
        id: flow.id,
        projectId: flow.projectId,
        platformId: run.platformId,
        userId: run.createdBy ?? null,
        operation: { type: FlowOperationType.CHANGE_STATUS, request: { status: FlowStatus.ENABLED } },
        auditExplanation: `Turn back on after an interrupted bulk piece upgrade to ${run.pieceName}@${run.targetVersion}`,
    }))
    if (!isNil(error)) {
        return { ...result, outcome: PieceUpgradeFlowOutcome.FAILED, error: describeError(error) }
    }
    return { ...result, outcome: PieceUpgradeFlowOutcome.UPGRADED }
}

function describeError(error: Error): string {
    if (error instanceof ActivepiecesError && error.error.code === ErrorCode.TRIGGER_UPDATE_STATUS) {
        return friendlyPieceErrorMessage(error.error.params.standardError) ?? error.message
    }
    return error.message
}

function toOperations({ plan, latestVersion, publishedVersion }: ToOperationsParams): { draft: FlowOperationRequest, published: FlowOperationRequest | null } | null {
    if (plan.reasons.length > 0 || plan.bumpedVersions.length === 0) {
        return null
    }
    const bumpedLatest = plan.bumpedVersions.find((flowVersion) => flowVersion.id === latestVersion.id)
    const bumpedPublished = isNil(publishedVersion) ? undefined : plan.bumpedVersions.find((flowVersion) => flowVersion.id === publishedVersion.id)
    return {
        draft: importOperation(bumpedLatest ?? latestVersion),
        published: isNil(bumpedPublished) ? null : importOperation(bumpedPublished),
    }
}

function importOperation(flowVersion: FlowVersion): FlowOperationRequest {
    return { type: FlowOperationType.IMPORT_FLOW, request: flowVersion }
}

function targetForRun(run: PieceUpgradeRun): StepTarget {
    return pieceUpgradeTargets.upgradeTo(run.targetVersion)
}

async function saveResults({ id, results, status }: SaveResultsParams): Promise<void> {
    await pieceUpgradeRunRepo().update(id, { results, status, ...countOutcomes(results) })
}

function stopPendingFlows(results: PieceUpgradeFlowResult[]): PieceUpgradeFlowResult[] {
    return results.map((result) => result.outcome === PieceUpgradeFlowOutcome.PENDING
        ? { ...result, outcome: PieceUpgradeFlowOutcome.FAILED, error: 'The upgrade stopped before reaching this flow' }
        : result)
}

function countOutcomes(results: PieceUpgradeFlowResult[]): { total: number, upgraded: number, skipped: number, failed: number } {
    const count = (outcome: PieceUpgradeFlowOutcome): number => results.filter((result) => result.outcome === outcome).length
    return {
        total: results.length,
        upgraded: count(PieceUpgradeFlowOutcome.UPGRADED),
        skipped: count(PieceUpgradeFlowOutcome.SKIPPED),
        failed: count(PieceUpgradeFlowOutcome.FAILED),
    }
}

function toSummary(run: PieceUpgradeRun): PieceUpgradeRunSummary {
    return omit(run, ['results'])
}

const DEFAULT_PAGE_SIZE = 10
const MAX_PAGE_SIZE = 100
const START_LOCK_TIMEOUT_SECONDS = 30
const JOB_ATTEMPTS = 3
const JOB_RETRY_DELAY_MS = 30_000
const ACTIVE_JOB_STATES: string[] = ['active', 'waiting', 'delayed', 'waiting-children', 'prioritized']

type StartParams = {
    platformId: PlatformId
    userId: UserId | null
    pieceName: string
    targetVersion: string
    flowIds?: string[]
}

type ListParams = {
    platformId: PlatformId
    pieceName: string
    cursor?: string
    limit?: number
}

type GetOneParams = {
    id: string
    platformId: PlatformId
}

type CreateRunParams = {
    platformId: PlatformId
    userId: UserId | null
    pieceName: string
    targetVersion: string
    type: PieceUpgradeRunType
    revertOf: string | null
    results: PieceUpgradeFlowResult[]
    log: FastifyBaseLogger
}

type AssertNoRunInProgressParams = {
    platformId: PlatformId
    pieceName: string
    log: FastifyBaseLogger
}

type UpgradeFlowParams = {
    run: StoredRun
    result: PieceUpgradeFlowResult
    targetFor: StepTarget
    log: FastifyBaseLogger
}

type FinishInterruptedPublishParams = {
    run: StoredRun
    result: PieceUpgradeFlowResult
    flow: Flow
    log: FastifyBaseLogger
}

type ToOperationsParams = {
    plan: FlowUpgradePlan
    latestVersion: FlowVersion
    publishedVersion: FlowVersion | null
}

type SaveResultsParams = {
    id: string
    results: PieceUpgradeFlowResult[]
    status: PieceUpgradeRunStatus
}

type StoredRun = Omit<PieceUpgradeRun, 'revertedBy'>
