import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { FlowActionType, flowStructureUtil, FlowTriggerType, FlowVersionState, ReleasePieceMigration } from '@activepieces/shared'
import type { FlowVersion } from '@activepieces/shared'
import semver from 'semver'
import { describe, expect, it } from 'vitest'
import { flowMigrations, Migration } from '../../../../../src/app/flows/flow-version/migrations'
import { flowMigrationPieceMoves } from '../../../../../src/app/flows/flow-version/migrations/piece-moves'

const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../../src/app/flows/flow-version/migrations')

describe('flow migrations that move pieces', () => {
    it('finds the migrations that write pieceVersion, so the declaration check below has something to check', async () => {
        const writers = (await migrationFiles()).filter((file) => file.writesPieceVersion).map((file) => file.name)
        expect(writers).toEqual(expect.arrayContaining([
            'migrate-v2-agent-piece.ts',
            'migrate-v23-upgrade-piece-versions.ts',
            'migrate-v24-openai-piece-version.ts',
            'migrate-v25-http-piece-version.ts',
            'migrate-v26-ai-piece-cost-billing.ts',
            'migrate-v27-oracle-database-piece-version.ts',
            'migrate-v28-ai-piece-model-picker.ts',
        ]))
        expect(writers).not.toContain('migrate-v16-agent-piece-tool-names.ts')
    })

    it('declares movesPieces on every migration that writes pieceVersion, and on no other', async () => {
        const files = await migrationFiles()
        const undeclared = files.filter((file) => file.writesPieceVersion && file.migrations.some((migration) => migration.movesPieces === undefined)).map((file) => file.name)
        const declaredWithoutWriting = files.filter((file) => !file.writesPieceVersion && file.migrations.some((migration) => migration.movesPieces !== undefined)).map((file) => file.name)
        expect(undeclared).toEqual([])
        expect(declaredWithoutWriting).toEqual([])
    })

    it('comes from a migration file for every registered migration', async () => {
        const fromFiles = new Set((await migrationFiles()).flatMap((file) => file.migrations))
        expect(flowMigrations.list().filter((migration) => !fromFiles.has(migration))).toEqual([])
    })

    it('gives every declared move a valid range and version, and every exemption a reason', async () => {
        const declarations = (await migrationFiles()).flatMap((file) => file.migrations.flatMap((migration) => migration.movesPieces === undefined ? [] : [migration.movesPieces]))
        expect(declarations.length).toBeGreaterThan(0)
        for (const declaration of declarations) {
            if (flowMigrationPieceMoves.isExempt(declaration)) {
                expect(declaration.exempt.length).toBeGreaterThan(40)
                continue
            }
            for (const move of declaration) {
                const parsed = ReleasePieceMigration.parse(move)
                expect(semver.validRange(parsed.from)).not.toBeNull()
                expect(semver.valid(parsed.to)).not.toBeNull()
                expect(semver.satisfies(parsed.to, parsed.from)).toBe(false)
            }
        }
    })

    it('moves a step from each declared range to the declared version, and leaves the target version where it is', async () => {
        const declared = (await migrationFiles()).flatMap((file) => file.migrations).flatMap((migration) => {
            const moves = migration.movesPieces
            return moves === undefined || flowMigrationPieceMoves.isExempt(moves) ? [] : moves.map((move) => ({ migration, move }))
        })
        expect(declared.length).toBeGreaterThanOrEqual(5)
        for (const { migration, move } of declared) {
            const from = semver.minVersion(move.from)?.version
            expect(from).toBeDefined()
            expect(await actionPinAfter({ migration, move, pieceVersion: from ?? '' })).toBe(move.to)
            expect(await actionPinAfter({ migration, move, pieceVersion: move.to })).toBe(move.to)
        }
    })
})

async function migrationFiles(): Promise<MigrationFile[]> {
    const names = readdirSync(MIGRATIONS_DIR).filter((name) => /^migrate-v\d+-.*\.ts$/.test(name)).sort()
    return Promise.all(names.map(async (name) => {
        const source = readFileSync(path.join(MIGRATIONS_DIR, name), 'utf-8')
        const exported: Record<string, unknown> = await import(path.join(MIGRATIONS_DIR, name))
        return { name, writesPieceVersion: PIECE_VERSION_WRITES.some((pattern) => pattern.test(source)), migrations: Object.values(exported).filter(isMigration) }
    }))
}

function isMigration(value: unknown): value is Migration {
    return typeof value === 'object' && value !== null && 'migrate' in value && typeof value.migrate === 'function' && 'targetSchemaVersion' in value
}

async function actionPinAfter({ migration, move, pieceVersion }: { migration: Migration, move: ReleasePieceMigration, pieceVersion: string }): Promise<string | undefined> {
    const migrated = await migration.migrate(flowWith({ move, pieceVersion, schemaVersion: migration.targetSchemaVersion }))
    const step = flowStructureUtil.getStep('step_1', migrated.trigger)
    return step?.type === FlowActionType.PIECE ? step.settings.pieceVersion : undefined
}

function flowWith({ move, pieceVersion, schemaVersion }: { move: ReleasePieceMigration, pieceVersion: string, schemaVersion: string | undefined }): FlowVersion {
    return {
        id: 'version',
        flowId: 'flow',
        displayName: 'Flow',
        created: '2026-12-01T00:00:00.000Z',
        updated: '2026-12-01T00:00:00.000Z',
        updatedBy: null,
        valid: true,
        state: FlowVersionState.DRAFT,
        schemaVersion,
        agentIds: [],
        connectionIds: [],
        notes: [],
        trigger: {
            type: FlowTriggerType.PIECE,
            name: 'trigger',
            displayName: 'Trigger',
            valid: true,
            lastUpdatedDate: '2026-12-01T00:00:00.000Z',
            settings: { pieceName: move.piece, pieceVersion, triggerName: 'new_item', input: {}, propertySettings: {} },
            nextAction: {
                type: FlowActionType.PIECE,
                name: 'step_1',
                displayName: 'Step',
                valid: true,
                lastUpdatedDate: '2026-12-01T00:00:00.000Z',
                settings: { pieceName: move.piece, pieceVersion, actionName: move.actions?.[0] ?? 'send', input: { provider: 'openai', model: 'gpt-4o' }, propertySettings: {} },
            },
        },
    }
}

const PIECE_VERSION_WRITES = [
    /\bpieceVersion\s*:(?!\s*string\b)/,
    /\.pieceVersion\s*=(?!=)/,
    /\bpinPieceToVersion\(/,
    /\bpieceUpgradeService\b/,
]

type MigrationFile = {
    name: string
    writesPieceVersion: boolean
    migrations: Migration[]
}
