import { afterAll, describe, expect, it } from 'bun:test'
import { spawnSync } from 'child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

const dir = mkdtempSync(join(tmpdir(), 'breaking-change-entry-'))
const today = new Date().toISOString().slice(0, 10)
const serverPackagesBuilt = ['packages/core/utils/dist', 'packages/core/shared/dist', 'packages/server/utils/dist'].every((path) => existsSync(path))

afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
})

describe('breaking-change-check --entry', () => {
    it('passes a complete entry whose check is in the published-checks fixture', () => {
        const result = check({ id: 'example-env-present', frontMatter: ['impact: flows-fail', 'affects:', '  editions: [ce, ee]', 'check:', '  schemaVersion: 1', '  kind: env', '  name: AP_FLOW_WORKER_CONCURRENCY', '  op: present'] })

        expect(result.status).toBe(0)
        expect(result.stdout).toContain('passes the same schema, check and rows rules as CI')
        expect(result.stdout).not.toContain('It has no check')
    })

    it('passes an entry with no check and asks for the reason in the PR', () => {
        const result = check({ id: 'health-path-moves', frontMatter: ['impact: blocks-upgrade', 'affects:', '  editions: [ce, ee]', '  installMethods: [helm, kubernetes]'] })

        expect(result.status).toBe(0)
        expect(result.stdout).toContain('It has no check: say in the PR description why no check kind fits.')
    })

    it('fails an entry without impact and affects.editions', () => {
        const result = check({ id: 'no-impact', frontMatter: [] })

        expect(result.status).toBe(1)
        expect(result.stderr).toContain('needs impact and affects.editions')
        expect(result.stderr).toContain('upgrade-check-author')
    })

    it('fails a new entry dated long ago', () => {
        const file = join(dir, 'copied-entry.md')
        writeFileSync(file, `---\nid: copied-entry\ntitle: "x"\nadded: '2026-01-05'\nimpact: flows-fail\naffects:\n  editions: [ce]\n---\nBody.\n`)

        const result = run({ args: ['--entry', file] })

        expect(result.status).toBe(1)
        expect(result.stderr).toContain('added: is 2026-01-05')
    })

    it('fails a check with a field the schema does not know', () => {
        const result = check({ id: 'unknown-field', frontMatter: ['impact: flows-fail', 'affects:', '  editions: [ce]', 'check: { schemaVersion: 1, kind: env, name: AP_X, op: present, value: 3 }'] })

        expect(result.status).toBe(1)
        expect(result.stderr).toContain('unknown-field.md')
    })

    it('fails a steps check whose version range is not semver', () => {
        const result = check({ id: 'bad-range', frontMatter: ['impact: flows-fail', 'affects:', '  editions: [ce]', 'check: { schemaVersion: 1, kind: steps, pieceName: "@activepieces/piece-slack", versionRange: "not a range" }'] })

        expect(result.status).toBe(1)
        expect(result.stderr).toContain('is not a semver range')
    })

    it('fails a check missing from the published-checks fixture and prints the line to append', () => {
        const result = check({ id: 'not-in-fixture', frontMatter: ['impact: flows-fail', 'affects:', '  editions: [ce]', 'check: { schemaVersion: 1, kind: env, name: AP_NOT_IN_FIXTURE, op: present }'] })

        expect(result.status).toBe(1)
        expect(result.stderr).toContain('Append this line')
        expect(result.stderr).toContain('{"id":"not-in-fixture","check":{')
        expect(result.stderr).toContain('"name":"AP_NOT_IN_FIXTURE"')
    })

    it('fails an entry whose id is not its file name', () => {
        const file = join(dir, 'other-name.md')
        writeFileSync(file, `---\nid: some-id\ntitle: "x"\nadded: '${today}'\n---\nBody.\n`)

        const result = run({ args: ['--entry', file] })

        expect(result.status).toBe(1)
        expect(result.stderr).toContain('must match the file name')
    })

    it('prints usage without a file', () => {
        expect(run({ args: ['--entry'] }).status).toBe(2)
    })

    it.skipIf(!serverPackagesBuilt)('fails a rows check on an excluded entity', () => {
        const result = check({ id: 'rows-on-runs', frontMatter: ['impact: flows-fail', 'affects:', '  editions: [ce]', 'check: { schemaVersion: 1, kind: rows, entity: flow_run, where: [], min: 1, subject: { field: flowId, column: flowId } }'] })

        expect(result.status).toBe(1)
        expect(result.stderr).toContain('entity "flow_run" is excluded from rows checks (log-sized)')
    }, 60_000)
})

function check({ id, frontMatter }: { id: string, frontMatter: string[] }): RunResult {
    const file = join(dir, `${id}.md`)
    writeFileSync(file, ['---', `id: ${id}`, `title: "${id}"`, `added: '${today}'`, ...frontMatter, '---', 'What changed.', '', '#### What you need to do', '', 'Do this.', ''].join('\n'))
    return run({ args: ['--entry', file] })
}

function run({ args }: { args: string[] }): RunResult {
    const result = spawnSync('bun', ['tools/scripts/breaking-change-check.ts', ...args], { encoding: 'utf-8' })
    return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

type RunResult = {
    status: number | null
    stdout: string
    stderr: string
}
