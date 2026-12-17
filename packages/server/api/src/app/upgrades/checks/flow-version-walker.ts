import { isNil, tryCatch } from '@activepieces/core-utils'
import { FlowOperationStatus, FlowVersion, LATEST_FLOW_SCHEMA_VERSION } from '@activepieces/shared'
import { SelectQueryBuilder } from 'typeorm'
import { flowRepo } from '../../flows/flow/flow.repo'
import { flowVersionRepo } from '../../flows/flow-version/flow-version.service'
import { flowMigrations } from '../../flows/flow-version/migrations'
import { migrateBranchToRouter } from '../../flows/flow-version/migrations/migrate-v0-branch-to-router'
import { system } from '../../helper/system/system'

async function* walk({ platformId }: { platformId: string }): AsyncGenerator<WalkedFlowVersion[]> {
    let cursor: string | null = null
    while (true) {
        const flows = await nextFlows({ platformId, cursor })
        if (flows.length === 0) {
            return
        }
        yield await versionsOf({ platformId, flows })
        if (flows.length < BATCH_SIZE) {
            return
        }
        cursor = flows[flows.length - 1].id
    }
}

async function nextFlows({ platformId, cursor }: { platformId: string, cursor: string | null }): Promise<FlowRow[]> {
    const query = flowRepo()
        .createQueryBuilder('flow')
        .select('flow.id', 'id')
        .addSelect('flow."publishedVersionId"', 'publishedVersionId')
        .addSelect('flow."projectId"', 'projectId')
        .innerJoin('project', 'project', 'project.id = flow."projectId"')
        .where('project."platformId" = :platformId', { platformId })
        .andWhere('project.deleted IS NULL')
        .andWhere('flow."operationStatus" != :deleting', { deleting: FlowOperationStatus.DELETING })
    const paged = cursor === null ? query : query.andWhere('flow.id > :cursor', { cursor })
    return paged.orderBy('flow.id', 'ASC').limit(BATCH_SIZE).getRawMany<FlowRow>()
}

async function versionsOf({ platformId, flows }: { platformId: string, flows: FlowRow[] }): Promise<WalkedFlowVersion[]> {
    const flowIds = flows.map((flow) => flow.id)
    const latest = await platformVersions({ platformId, flowIds })
        .andWhere('fv."flowId" IN (:...flowIds)', { flowIds })
        .distinctOn(['fv.flowId'])
        .orderBy('fv.flowId')
        .addOrderBy('fv.created', 'DESC')
        .getMany()
    const latestIds = new Set(latest.map((version) => version.id))
    const publishedIds = flows.flatMap((flow) => flow.publishedVersionId === null || latestIds.has(flow.publishedVersionId) ? [] : [flow.publishedVersionId])
    const published = publishedIds.length === 0
        ? []
        : await platformVersions({ platformId, flowIds }).andWhere('fv.id IN (:...publishedIds)', { publishedIds }).getMany()
    const publishedVersionIds = new Set(flows.flatMap((flow) => flow.publishedVersionId === null ? [] : [flow.publishedVersionId]))
    const versions = await Promise.all([...published, ...latest].map((version) => asLoaded({ version })))
    const projectOf = new Map(flows.map((flow) => [flow.id, flow.projectId]))
    return versions.map((version) => ({
        flowId: version.flowId,
        projectId: projectOf.get(version.flowId) ?? null,
        version,
        state: publishedVersionIds.has(version.id) ? 'published' : 'draft',
    }))
}

async function asLoaded({ version }: { version: FlowVersion }): Promise<FlowVersion> {
    if (version.schemaVersion === LATEST_FLOW_SCHEMA_VERSION) {
        return version
    }
    const { data: migrated, error } = await tryCatch(() => flowMigrations.preview({ ...version, schemaVersion: version.schemaVersion ?? undefined }))
    if (error === null) {
        return migrated
    }
    system.globalLogger().warn({ error, flowVersion: { id: version.id, schemaVersion: version.schemaVersion } }, 'Upgrade checks read a flow version without its flow migrations, because they failed')
    return isNil(version.schemaVersion) ? migrateBranchToRouter.migrate(version) : version
}

function platformVersions({ platformId, flowIds }: { platformId: string, flowIds: string[] }): SelectQueryBuilder<FlowVersion> {
    return flowVersionRepo()
        .createQueryBuilder('fv')
        .innerJoin('flow', 'flow', 'flow.id = fv."flowId"')
        .innerJoin('project', 'project', 'project.id = flow."projectId"')
        .where('project."platformId" = :platformId', { platformId })
        .andWhere('flow.id IN (:...flowIds)', { flowIds })
}

const BATCH_SIZE = 100

export const flowVersionWalker = { walk, BATCH_SIZE }

export type WalkedFlowVersion = {
    flowId: string
    projectId: string | null
    version: FlowVersion
    state: WalkedVersionState
}

export type WalkedVersionState = 'published' | 'draft'

type FlowRow = {
    id: string
    publishedVersionId: string | null
    projectId: string
}
