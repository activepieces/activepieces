import { execFileSync } from 'child_process'
import * as fs from 'fs'
import * as postgresConnection from '../../packages/server/api/src/app/database/postgres-connection'
import type { Migration } from '../../packages/server/api/src/app/database/migration'
import type { BackgroundMigration } from '../../packages/server/api/src/app/database/background-migration'
import { releaseMigrationsSince } from './release-migrations-since'

const MIGRATIONS_SOURCE = 'packages/server/api/src/app/database/postgres-connection.ts'

function git({ args }: { args: string[] }): string {
    return execFileSync('git', args, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] })
}

function knownTags(): string[] {
    const local = git({ args: ['tag', '--list'] }).split('\n')
    const remote = tryGit({ args: ['ls-remote', '--tags', '--refs', 'origin'] })
        .split('\n')
        .map((line) => line.split('refs/tags/')[1] ?? '')
    return [...new Set([...local, ...remote].map((tag) => tag.trim()).filter((tag) => tag.length > 0))]
}

function tryGit({ args }: { args: string[] }): string {
    try {
        return git({ args })
    }
    catch {
        return ''
    }
}

function sourceAt({ tag }: { tag: string }): string {
    if (tryGit({ args: ['rev-parse', '--quiet', '--verify', `refs/tags/${tag}^{commit}`] }).trim().length === 0) {
        git({ args: ['fetch', '--no-tags', '--depth=1', 'origin', `refs/tags/${tag}:refs/tags/${tag}`] })
    }
    return git({ args: ['show', `${tag}:${MIGRATIONS_SOURCE}`] })
}

function addedMigrations<T>({ classes, previousSource }: { classes: (new () => T)[], previousSource: string | undefined }): T[] {
    const added = new Set(releaseMigrationsSince.addedSince({ names: classes.map((M) => M.name), previousSource }))
    return classes.filter((M) => added.has(M.name)).map((M) => new M())
}

function backgroundClasses(): (new () => BackgroundMigration)[] {
    const { getBackgroundMigrations } = postgresConnection
    if (typeof getBackgroundMigrations !== 'function') {
        return []
    }
    return getBackgroundMigrations()
}

function main(): void {
    const tag = process.argv[2]
    if (!tag) {
        console.error('Usage: check-release-migrations.ts <version or tag> [--json]')
        process.exit(1)
    }
    const previous = releaseMigrationsSince.previousTag({ tag, tags: knownTags() })
    const previousSource = previous === undefined ? undefined : sourceAt({ tag: previous })
    const since = previous === undefined ? 'with no earlier release' : `since ${previous}`

    const migrations: Migration[] = addedMigrations({ classes: postgresConnection.getMigrations(), previousSource })
    const breakingMigrations = migrations.filter((m) => m.breaking === true)
    const backgroundMigrations = addedMigrations({ classes: backgroundClasses(), previousSource })
    const migrationsJson = JSON.stringify({
        blocking: migrations.length,
        background: backgroundMigrations.length,
        breaking: breakingMigrations.map((m) => m.name ?? 'unknown'),
    })

    const outputFile = process.env.GITHUB_OUTPUT
    if (outputFile) {
        fs.appendFileSync(outputFile, `migration_count=${migrations.length}\n`)
        fs.appendFileSync(outputFile, `has_breaking=${breakingMigrations.length > 0}\n`)
        fs.appendFileSync(outputFile, `breaking_names=${breakingMigrations.map((m) => m.name ?? 'unknown').join(', ')}\n`)
        fs.appendFileSync(outputFile, `migrations_json=${migrationsJson}\n`)
    }

    if (process.argv.includes('--json')) {
        console.log(migrationsJson)
        return
    }

    if (migrations.length === 0) {
        console.log(`No migrations added in ${tag} ${since}.`)
    }
    else {
        console.log(`Found ${migrations.length} migration(s) added in ${tag} ${since}:`)
        for (const m of migrations) {
            const label = m.breaking === true ? 'BREAKING' : 'safe'
            console.log(`  ${label}: ${m.name ?? 'unknown'}`)
        }
    }
    if (backgroundMigrations.length > 0) {
        console.log(`Found ${backgroundMigrations.length} background migration(s) added in ${tag} ${since}:`)
        for (const m of backgroundMigrations) {
            console.log(`  background: ${m.name}`)
        }
    }

    if (breakingMigrations.length > 0) {
        console.log(`\n${breakingMigrations.length} breaking migration(s) detected.`)
    }
}

main()
