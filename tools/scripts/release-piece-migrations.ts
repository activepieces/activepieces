import { readFileSync } from 'fs'
import { parseArgs } from 'util'
import { releaseVersion } from '../../packages/core/shared/src/lib/core/release-feed/release-version'

function previousTag({ tags, tag }: { tags: string[], tag: string }): string | null {
    return tags
        .filter((candidate) => !RC_TAG.test(candidate) && releaseVersion.compare({ a: candidate, b: tag }) < 0)
        .sort((a, b) => releaseVersion.compare({ a: b, b: a }))[0] ?? null
}

function latestSchemaVersionIn({ source }: { source: string }): number | null {
    const match = LATEST_SCHEMA_PATTERN.exec(source)
    return match === null ? null : Number(match[1])
}

function movesAddedSince({ migrations, previousSchemaVersion }: { migrations: DeclaredMigration[], previousSchemaVersion: number }): AddedMoves {
    const added = migrations.filter((migration) => migration.targetSchemaVersion !== undefined && Number(migration.targetSchemaVersion) >= previousSchemaVersion)
    return {
        moves: added.flatMap((migration) => Array.isArray(migration.movesPieces) ? migration.movesPieces.map(toFeedMove) : []),
        exempt: added.flatMap((migration) => migration.movesPieces !== undefined && !Array.isArray(migration.movesPieces) ? [`v${migration.targetSchemaVersion}: ${migration.movesPieces.exempt}`] : []),
    }
}

function toFeedMove(move: PieceMove): PieceMove {
    return { piece: move.piece, from: move.from, to: move.to, ...(move.actions === undefined ? {} : { actions: move.actions }) }
}

function tagsIn({ feedText }: { feedText: string }): string[] {
    const parsed: unknown = JSON.parse(feedText)
    if (!Array.isArray(parsed)) {
        throw new Error('the release feed is not a JSON list')
    }
    return parsed.flatMap((entry: unknown) => typeof entry === 'object' && entry !== null && 'tag' in entry && typeof entry.tag === 'string' ? [entry.tag] : [])
}

function schemaVersionAt({ ref }: { ref: string }): number | null {
    Bun.spawnSync(['git', 'fetch', '--no-tags', '--depth=1', 'origin', `refs/tags/${ref}:refs/tags/${ref}`], { stdout: 'ignore', stderr: 'inherit' })
    const grep = Bun.spawnSync(['git', 'grep', '-h', 'LATEST_FLOW_SCHEMA_VERSION =', ref, '--', 'packages'], { stdout: 'pipe', stderr: 'inherit' })
    return grep.exitCode === 0 ? latestSchemaVersionIn({ source: grep.stdout.toString() }) : null
}

async function registeredMigrations(): Promise<DeclaredMigration[] | null> {
    const module: Record<string, unknown> = await import('../../packages/server/api/src/app/flows/flow-version/migrations')
    const flowMigrations = module.flowMigrations
    if (typeof flowMigrations !== 'object' || flowMigrations === null || !('list' in flowMigrations) || typeof flowMigrations.list !== 'function') {
        return null
    }
    const list: unknown = flowMigrations.list()
    return Array.isArray(list) ? list.filter(isDeclaredMigration) : null
}

function isDeclaredMigration(value: unknown): value is DeclaredMigration {
    return typeof value === 'object' && value !== null && 'targetSchemaVersion' in value
}

async function main(): Promise<void> {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: { feed: { type: 'string', default: 'releases.json' } } })
    const tag = positionals[0]
    if (tag === undefined) {
        console.error('usage: bun tools/scripts/release-piece-migrations.ts <tag> [--feed releases.json]   run in a checkout of the tag; prints the piece moves of the flow migrations added since the previous release as JSON')
        process.exit(1)
    }
    const previous = previousTag({ tags: tagsIn({ feedText: readFileSync(values.feed, 'utf-8') }), tag })
    const previousSchemaVersion = previous === null ? null : schemaVersionAt({ ref: previous })
    const migrations = await registeredMigrations()
    if (previous === null || previousSchemaVersion === null || migrations === null) {
        console.error(`::warning::${tag}: piece migrations left empty (${previous === null ? 'no earlier release in the feed' : previousSchemaVersion === null ? `could not read LATEST_FLOW_SCHEMA_VERSION at ${previous}` : 'this tag does not list its flow migrations'}).`)
        process.stdout.write('[]\n')
        return
    }
    const { moves, exempt } = movesAddedSince({ migrations, previousSchemaVersion })
    console.error(`${tag}: ${moves.length} piece move(s) from flow migrations added since ${previous} (schema ${previousSchemaVersion}).${exempt.map((reason) => `\n  exempt ${reason}`).join('')}`)
    process.stdout.write(JSON.stringify(moves) + '\n')
}

const RC_TAG = /-rc\.\d+$/
const LATEST_SCHEMA_PATTERN = /LATEST_FLOW_SCHEMA_VERSION\s*=\s*['"](\d+)['"]/

export const releasePieceMigrations = { previousTag, latestSchemaVersionIn, movesAddedSince, tagsIn }

export type PieceMove = {
    piece: string
    from: string
    to: string
    actions?: string[]
}

export type DeclaredMigration = {
    targetSchemaVersion: string | undefined
    movesPieces?: PieceMove[] | { exempt: string }
}

type AddedMoves = {
    moves: PieceMove[]
    exempt: string[]
}

if (import.meta.main) {
    main().catch((error: unknown) => {
        console.error(`::error::${error instanceof Error ? error.message : String(error)}`)
        process.exit(1)
    })
}
