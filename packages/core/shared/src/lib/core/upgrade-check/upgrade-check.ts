import { z } from 'zod'

export const UPGRADE_CHECK_SCHEMA_VERSION = 1

export enum UpgradeCheckKind {
    ENV = 'env',
    STEPS = 'steps',
    CODE = 'code',
    CONNECTIONS = 'connections',
    ROWS = 'rows',
    INFRA = 'infra',
    ALL_OF = 'allOf',
    ANY_OF = 'anyOf',
}

export enum UpgradeCheckEnvTarget {
    APP = 'app',
    WORKERS = 'workers',
    ALL = 'all',
}

export enum UpgradeCheckCodeRuntime {
    NODE = 'node',
    DENO = 'deno',
}

export enum UpgradeCheckConnectionAuthType {
    OAUTH2 = 'OAUTH2',
    PLATFORM_OAUTH2 = 'PLATFORM_OAUTH2',
    CLOUD_OAUTH2 = 'CLOUD_OAUTH2',
    SECRET_TEXT = 'SECRET_TEXT',
    BASIC_AUTH = 'BASIC_AUTH',
    CUSTOM_AUTH = 'CUSTOM_AUTH',
    OIDC = 'OIDC',
    NO_AUTH = 'NO_AUTH',
}

export enum UpgradeCheckInfraComponent {
    POSTGRES = 'postgres',
    REDIS = 'redis',
    PGVECTOR = 'pgvector',
    NODE = 'node',
}

export enum UpgradeCheckInfraPrivilege {
    CREATE_INDEX_CONCURRENTLY = 'create_index_concurrently',
}

export enum UpgradeFindingSubjectField {
    FLOW_ID = 'flowId',
    STEP_NAME = 'stepName',
    CONNECTION_ID = 'connectionId',
    PROJECT_ID = 'projectId',
    WORKER_ID = 'workerId',
    PIECE_NAME = 'pieceName',
}

function leafSchemas<V extends z.ZodType>({ schemaVersion }: { schemaVersion: V }) {
    const envFields = {
        kind: z.literal(UpgradeCheckKind.ENV),
        schemaVersion,
        name: z.string().regex(/^AP_[A-Z0-9_]+$/).max(100),
        on: z.enum(UpgradeCheckEnvTarget).optional(),
    }
    const infraFields = {
        kind: z.literal(UpgradeCheckKind.INFRA),
        schemaVersion,
    }
    const settingFields = {
        ...infraFields,
        probe: z.literal('setting'),
        setting: z.string().regex(/^[a-z_][a-z0-9_.]*$/).max(63),
    }
    const [firstComparison, ...otherComparisons] = comparisonConditions()
    const env = z.discriminatedUnion('op', [
        z.strictObject({ ...envFields, op: z.literal('present') }),
        z.strictObject({ ...envFields, op: z.literal('absent') }),
        ...comparisonConditions().map((condition) => condition.extend(envFields)),
    ])
    const steps = z.strictObject({
        kind: z.literal(UpgradeCheckKind.STEPS),
        schemaVersion,
        pieceName: PieceName,
        versionRange: z.string().min(1).max(100),
        actions: z.array(z.string().min(1)).min(1).max(50).optional(),
        triggers: z.array(z.string().min(1)).min(1).max(50).optional(),
    })
    const code = z.strictObject({
        kind: z.literal(UpgradeCheckKind.CODE),
        schemaVersion,
        pattern: z.string().min(1).max(500),
        ignoreCase: z.boolean().optional(),
        runtime: z.enum(UpgradeCheckCodeRuntime).optional(),
    })
    const connections = z.strictObject({
        kind: z.literal(UpgradeCheckKind.CONNECTIONS),
        schemaVersion,
        pieceName: PieceName,
        authType: z.enum(UpgradeCheckConnectionAuthType).optional(),
    })
    const rows = z.strictObject({
        kind: z.literal(UpgradeCheckKind.ROWS),
        schemaVersion,
        entity: Column,
        where: z.array(RowsCondition).max(10),
        min: z.number().int().min(1),
        subject: z.union([
            z.strictObject({
                field: z.enum([UpgradeFindingSubjectField.FLOW_ID, UpgradeFindingSubjectField.CONNECTION_ID]),
                column: Column,
            }),
            z.strictObject({
                field: z.literal(UpgradeFindingSubjectField.PROJECT_ID),
                column: z.literal('projectId'),
            }),
        ]),
    })
    const infra = z.discriminatedUnion('probe', [
        z.strictObject({ ...infraFields, probe: z.literal('version'), component: z.enum(UpgradeCheckInfraComponent), min: z.string().min(1).max(50) }),
        z.strictObject({ ...infraFields, probe: z.literal('privilege'), privilege: z.enum(UpgradeCheckInfraPrivilege) }),
        z.discriminatedUnion('op', [firstComparison.extend(settingFields), ...otherComparisons.map((condition) => condition.extend(settingFields))]),
    ])
    const leaf = z.discriminatedUnion('kind', [env, steps, code, connections, rows, infra])
    return { env, steps, code, connections, rows, infra, leaf }
}

function comparisonConditions() {
    return [
        z.strictObject({ op: z.literal('in'), values: z.array(z.string()).min(1).max(50) }),
        z.strictObject({ op: z.literal('notIn'), values: z.array(z.string()).min(1).max(50) }),
        z.strictObject({ op: z.literal('gt'), value: z.number() }),
        z.strictObject({ op: z.literal('gte'), value: z.number() }),
        z.strictObject({ op: z.literal('lt'), value: z.number() }),
        z.strictObject({ op: z.literal('lte'), value: z.number() }),
    ] as const
}

const SchemaVersion = z.literal(UPGRADE_CHECK_SCHEMA_VERSION)

const ComparableValue = z.union([z.string(), z.number(), z.boolean()])

const PieceName = z.string().min(1).max(200)

const Column = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/).max(63)

const RowsCondition = z.discriminatedUnion('op', [
    z.strictObject({
        op: z.literal('eq'),
        column: Column,
        path: z.array(z.string().regex(/^[A-Za-z0-9_-]+$/).max(100)).min(1).max(5).optional(),
        value: ComparableValue,
    }),
    z.strictObject({ op: z.literal('in'), column: Column, values: z.array(ComparableValue).min(1).max(100) }),
    z.strictObject({ op: z.literal('isNull'), column: Column }),
    z.strictObject({ op: z.literal('notNull'), column: Column }),
])

const nodeLeaves = leafSchemas({ schemaVersion: SchemaVersion.optional() })

const rootLeaves = leafSchemas({ schemaVersion: SchemaVersion })

export const UpgradeEnvCheck = nodeLeaves.env
export const UpgradeStepsCheck = nodeLeaves.steps
export const UpgradeCodeCheck = nodeLeaves.code
export const UpgradeConnectionsCheck = nodeLeaves.connections
export const UpgradeRowsCondition = RowsCondition
export const UpgradeRowsCheck = nodeLeaves.rows
export const UpgradeInfraCheck = nodeLeaves.infra
export const UpgradeCheckLeaf = nodeLeaves.leaf

export const UpgradeCompositeCheck = z.strictObject({
    kind: z.enum([UpgradeCheckKind.ALL_OF, UpgradeCheckKind.ANY_OF]),
    schemaVersion: SchemaVersion.optional(),
    get checks(): z.ZodArray<z.ZodType<UpgradeCheckNode>> {
        return z.array(UpgradeCheckNode).min(1).max(20)
    },
})

export const UpgradeCheckNode: z.ZodType<UpgradeCheckNode> = z.discriminatedUnion('kind', [UpgradeCheckLeaf, UpgradeCompositeCheck])

export const UpgradeCheck = z.discriminatedUnion('kind', [
    rootLeaves.leaf,
    z.strictObject({
        kind: z.enum([UpgradeCheckKind.ALL_OF, UpgradeCheckKind.ANY_OF]),
        schemaVersion: SchemaVersion,
        get checks(): z.ZodArray<z.ZodType<UpgradeCheckNode>> {
            return z.array(UpgradeCheckNode).min(1).max(20)
        },
    }),
])

export const UPGRADE_CHECK_LEAF_KINDS: UpgradeCheckKind[] = [
    UpgradeCheckKind.ENV,
    UpgradeCheckKind.STEPS,
    UpgradeCheckKind.CODE,
    UpgradeCheckKind.CONNECTIONS,
    UpgradeCheckKind.ROWS,
    UpgradeCheckKind.INFRA,
]

export type UpgradeEnvCheck = z.infer<typeof UpgradeEnvCheck>
export type UpgradeStepsCheck = z.infer<typeof UpgradeStepsCheck>
export type UpgradeCodeCheck = z.infer<typeof UpgradeCodeCheck>
export type UpgradeConnectionsCheck = z.infer<typeof UpgradeConnectionsCheck>
export type UpgradeRowsCondition = z.infer<typeof UpgradeRowsCondition>
export type UpgradeRowsCheck = z.infer<typeof UpgradeRowsCheck>
export type UpgradeInfraCheck = z.infer<typeof UpgradeInfraCheck>
export type UpgradeCheckLeaf = z.infer<typeof UpgradeCheckLeaf>
export type UpgradeCompositeCheck = {
    kind: UpgradeCheckKind.ALL_OF | UpgradeCheckKind.ANY_OF
    schemaVersion?: typeof UPGRADE_CHECK_SCHEMA_VERSION
    checks: UpgradeCheckNode[]
}
export type UpgradeCheckNode = UpgradeCheckLeaf | UpgradeCompositeCheck
export type UpgradeCheck = z.infer<typeof UpgradeCheck>
