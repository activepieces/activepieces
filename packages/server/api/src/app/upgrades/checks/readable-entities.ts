import { isNil } from '@activepieces/core-utils'
import { UPGRADE_ROWS_EXCLUSIONS, UpgradeFindingSubjectField, UpgradeRowsCheck, UpgradeRowsCondition, UpgradeRowsExclusionReason, upgradeRowsRules } from '@activepieces/shared'
import { DataSource, EntityMetadata } from 'typeorm'
import { ConnectionMetadataBuilder } from 'typeorm/connection/ConnectionMetadataBuilder.js'
import { commonProperties, databaseConnection } from '../../database/database-connection'

let liveCatalog: ReadableEntityCatalog | null = null

function live(): ReadableEntityCatalog {
    liveCatalog ??= derive({ entities: databaseConnection().entityMetadatas.map((metadata) => shapeOf({ metadata })) })
    return liveCatalog
}

async function offline(): Promise<ReadableEntityCatalog> {
    const dataSource = new DataSource({ type: 'postgres', entities: commonProperties.entities })
    const metadatas = await new ConnectionMetadataBuilder(dataSource).buildEntityMetadatas(commonProperties.entities)
    return derive({ entities: metadatas.map((metadata) => shapeOf({ metadata })) })
}

function derive({ entities }: { entities: EntityShape[] }): ReadableEntityCatalog {
    const byName = new Map(entities.map((entity) => [entity.name, entity]))
    const classified = entities.map((entity) => ({ entity, scope: scopeOf({ entity }), exclusion: upgradeRowsRules.exclusionOf({ entity: entity.name }) }))
    return {
        readable: classified.flatMap(({ entity, scope, exclusion }) => isNil(scope) || !isNil(exclusion) ? [] : [{
            ...entity,
            scope,
            columns: entity.columns.filter((column) => !upgradeRowsRules.isSecretColumn({ entity: entity.name, column: column.name })),
        }]),
        excluded: new Map(classified.flatMap(({ entity, exclusion }) => isNil(exclusion) ? [] : [[entity.name, exclusion]])),
        unclassified: classified.filter(({ scope, exclusion }) => isNil(scope) && isNil(exclusion)).map(({ entity }) => entity.name),
        staleExclusions: Object.entries(UPGRADE_ROWS_EXCLUSIONS)
            .filter(([name, reason]) => {
                const entity = byName.get(name)
                return isNil(entity) || (reason === UpgradeRowsExclusionReason.NO_SCOPE && !isNil(scopeOf({ entity })))
            })
            .map(([name]) => name),
    }
}

function problems({ check, catalog }: { check: UpgradeRowsCheck, catalog: ReadableEntityCatalog }): RowsCheckProblem[] {
    const exclusion = catalog.excluded.get(check.entity)
    if (!isNil(exclusion)) {
        return [{ unsupported: false, message: `entity "${check.entity}" is excluded from rows checks (${exclusion})` }]
    }
    if (catalog.unclassified.includes(check.entity)) {
        return [{ unsupported: false, message: `entity "${check.entity}" has no platformId or projectId` }]
    }
    const entity = catalog.readable.find((candidate) => candidate.name === check.entity)
    if (isNil(entity)) {
        return [{ unsupported: true, message: `entity "${check.entity}" does not exist in this version` }]
    }
    if (check.subject.field === UpgradeFindingSubjectField.PROJECT_ID && entity.scope === ReadableEntityScope.PLATFORM) {
        return [{ unsupported: false, message: `entity "${check.entity}" has no projectId column, so it cannot report projects` }]
    }
    const subject = columnProblems({ entity, column: check.subject.column, allowed: (kind) => kind === ReadableColumnKind.SCALAR && ID_COLUMN.test(check.subject.column), use: 'the subject' })
    return [...check.where.flatMap((condition) => columnProblems({ entity, column: condition.column, allowed: (kind) => operatorSuits({ condition, kind }), use: `"${condition.op}"` })), ...subject]
}

function columnProblems({ entity, column, allowed, use }: { entity: ReadableEntity, column: string, allowed: (kind: ReadableColumnKind) => boolean, use: string }): RowsCheckProblem[] {
    if (upgradeRowsRules.isSecretColumn({ entity: entity.name, column })) {
        return [{ unsupported: false, message: `column "${entity.name}.${column}" is secret` }]
    }
    const found = entity.columns.find((candidate) => candidate.name === column)
    if (isNil(found)) {
        return [{ unsupported: true, message: `column "${entity.name}.${column}" does not exist in this version` }]
    }
    return allowed(found.kind) ? [] : [{ unsupported: false, message: `column "${entity.name}.${column}" (${found.kind}) cannot be used for ${use}` }]
}

function operatorSuits({ condition, kind }: { condition: UpgradeRowsCondition, kind: ReadableColumnKind }): boolean {
    switch (condition.op) {
        case 'isNull':
        case 'notNull':
            return true
        case 'in':
            return kind === ReadableColumnKind.SCALAR
        case 'eq':
            return isNil(condition.path) ? kind === ReadableColumnKind.SCALAR : kind === ReadableColumnKind.JSONB
    }
}

function scopeOf({ entity }: { entity: EntityShape }): ReadableEntityScope | null {
    const names = entity.columns.map((column) => column.name)
    if (names.includes('platformId')) {
        return names.includes('projectId') ? ReadableEntityScope.PLATFORM_OR_PROJECT : ReadableEntityScope.PLATFORM
    }
    return names.includes('projectId') ? ReadableEntityScope.PROJECT : null
}

function shapeOf({ metadata }: { metadata: EntityMetadata }): EntityShape {
    return {
        name: metadata.name,
        tableName: metadata.tableName,
        deletedColumn: metadata.deleteDateColumn?.databaseName ?? null,
        columns: metadata.columns.map((column) => ({
            name: column.propertyName,
            databaseName: column.databaseName,
            kind: kindOf({ type: typeof column.type === 'string' ? column.type : column.type.name, isArray: column.isArray }),
        })),
    }
}

function kindOf({ type, isArray }: { type: string, isArray: boolean }): ReadableColumnKind {
    if (type === 'jsonb' && !isArray) {
        return ReadableColumnKind.JSONB
    }
    return isArray || OTHER_TYPES.includes(type) ? ReadableColumnKind.OTHER : ReadableColumnKind.SCALAR
}

const ID_COLUMN = /^(id|[A-Za-z0-9]*Id)$/
const OTHER_TYPES = ['json', 'bytea', 'vector']

export const readableEntities = { live, offline, derive, problems }

export enum ReadableEntityScope {
    PLATFORM = 'platform',
    PROJECT = 'project',
    PLATFORM_OR_PROJECT = 'platform-or-project',
}

export enum ReadableColumnKind {
    SCALAR = 'scalar',
    JSONB = 'jsonb',
    OTHER = 'other',
}

export type ReadableColumn = {
    name: string
    databaseName: string
    kind: ReadableColumnKind
}

export type EntityShape = {
    name: string
    tableName: string
    deletedColumn: string | null
    columns: ReadableColumn[]
}

export type ReadableEntity = EntityShape & {
    scope: ReadableEntityScope
}

export type ReadableEntityCatalog = {
    readable: ReadableEntity[]
    excluded: Map<string, UpgradeRowsExclusionReason>
    unclassified: string[]
    staleExclusions: string[]
}

export type RowsCheckProblem = {
    unsupported: boolean
    message: string
}
