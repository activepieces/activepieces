import { isNil } from '@activepieces/core-utils'
import { UpgradeFindingSubject, UpgradeFindingSubjectField, UpgradeRowsCheck, UpgradeRowsCondition } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { transaction } from '../../core/db/transaction'
import { databaseConnection } from '../../database/database-connection'
import { readableEntities, ReadableEntity, ReadableEntityScope } from './readable-entities'
import { UnsupportedCheckError, UpgradeCheckMatch } from './upgrade-check-types'

async function evaluate({ check, platformId }: { check: UpgradeRowsCheck, platformId: string }): Promise<UpgradeCheckMatch[]> {
    const catalog = readableEntities.live()
    const problems = readableEntities.problems({ check, catalog })
    const entity = catalog.readable.find((candidate) => candidate.name === check.entity)
    const message = problems.map((problem) => problem.message).join('; ')
    if (problems.some((problem) => !problem.unsupported)) {
        throw new Error(message)
    }
    if (problems.length > 0 || isNil(entity)) {
        throw new UnsupportedCheckError(message)
    }
    const query = buildQuery({ check, entity, platformId })
    const subject = column({ entity, name: check.subject.column })
    const { count, ids } = await readOnly({
        fn: async (manager) => {
            const counted: CountRow[] = await manager.query(`SELECT count(*)::int AS "count" ${query.from} WHERE ${query.where}`, query.params)
            const subjects: SubjectRow[] = await manager.query(`SELECT DISTINCT ${subject} AS "id" ${query.from} WHERE ${query.where} AND ${subject} IS NOT NULL ORDER BY 1 LIMIT ${MAX_SUBJECTS}`, query.params)
            return { count: counted[0].count, ids: subjects.map((row) => String(row.id)) }
        },
    })
    if (count < check.min) {
        return []
    }
    const detail = `${count} ${entity.name} ${count === 1 ? 'row matches' : 'rows match'} this check`
    return ids.length === 0 ? [{ subject: {}, detail }] : ids.map((id) => ({ subject: subjectOf({ field: check.subject.field, id }), detail }))
}

function subjectOf({ field, id }: { field: UpgradeRowsCheck['subject']['field'], id: string }): UpgradeFindingSubject {
    switch (field) {
        case UpgradeFindingSubjectField.FLOW_ID:
            return { flowId: id }
        case UpgradeFindingSubjectField.CONNECTION_ID:
            return { connectionId: id }
        case UpgradeFindingSubjectField.PROJECT_ID:
            return { projectId: id }
    }
}

async function readOnly<T>({ fn }: { fn: (manager: EntityManager) => Promise<T> }): Promise<T> {
    return transaction(async (manager) => {
        await manager.query('SET TRANSACTION READ ONLY')
        await manager.query(`SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`)
        return fn(manager)
    })
}

function buildQuery({ check, entity, platformId }: { check: UpgradeRowsCheck, entity: ReadableEntity, platformId: string }): BuiltQuery {
    const table = escape({ name: entity.tableName })
    const params: unknown[] = [platformId]
    const bind = (value: unknown): string => {
        params.push(value)
        return `$${params.length}`
    }
    const scoped = scopeSql({ table, scope: entity.scope })
    const notDeleted = isNil(entity.deletedColumn) ? [] : [`t.${escape({ name: entity.deletedColumn })} IS NULL`]
    const conditions = check.where.map((condition) => conditionSql({ condition, target: column({ entity, name: condition.column }), bind }))
    return { from: scoped.from, where: [scoped.where, ...notDeleted, ...conditions].join(' AND '), params }
}

function scopeSql({ table, scope }: { table: string, scope: ReadableEntityScope }): { from: string, where: string } {
    switch (scope) {
        case ReadableEntityScope.PLATFORM:
            return { from: `FROM ${table} t`, where: 't."platformId" = $1' }
        case ReadableEntityScope.PROJECT:
            return { from: `FROM ${table} t INNER JOIN "project" p ON p."id" = t."projectId"`, where: 'p."platformId" = $1 AND p."deleted" IS NULL' }
        case ReadableEntityScope.PLATFORM_OR_PROJECT:
            return {
                from: `FROM ${table} t LEFT JOIN "project" p ON p."id" = t."projectId"`,
                where: '(t."platformId" = $1 OR (t."platformId" IS NULL AND p."platformId" = $1)) AND (t."projectId" IS NULL OR (p."id" IS NOT NULL AND p."deleted" IS NULL))',
            }
    }
}

function conditionSql({ condition, target, bind }: { condition: UpgradeRowsCondition, target: string, bind: (value: unknown) => string }): string {
    switch (condition.op) {
        case 'isNull':
            return `${target} IS NULL`
        case 'notNull':
            return `${target} IS NOT NULL`
        case 'in':
            return `${target} IN (${condition.values.map(bind).join(', ')})`
        case 'eq':
            return isNil(condition.path)
                ? `${target} = ${bind(condition.value)}`
                : `${target} #> ${bind(condition.path)}::text[] = ${bind(JSON.stringify(condition.value))}::jsonb`
    }
}

function column({ entity, name }: { entity: ReadableEntity, name: string }): string {
    const found = entity.columns.find((candidate) => candidate.name === name)
    if (isNil(found)) {
        throw new UnsupportedCheckError(`column "${entity.name}.${name}" does not exist in this version`)
    }
    return `t.${escape({ name: found.databaseName })}`
}

function escape({ name }: { name: string }): string {
    return databaseConnection().driver.escape(name)
}

const STATEMENT_TIMEOUT_MS = 5000
const MAX_SUBJECTS = 50

export const rowsCheck = { evaluate, readOnly }

type BuiltQuery = {
    from: string
    where: string
    params: unknown[]
}

type CountRow = {
    count: number
}

type SubjectRow = {
    id: string | number
}
