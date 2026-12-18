import { afterAll, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { upgradeCheckTry } from './upgrade-check-try'

const dir = mkdtempSync(join(tmpdir(), 'upgrade-check-try-'))

afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
})

describe('upgrade-check-try', () => {
    it('defaults to the local dev instance and the seeded dev user', () => {
        expect(upgradeCheckTry.parseArgs({ argv: ['--entry', 'a.md'] })).toEqual({ entry: 'a.md', url: 'http://localhost:4200', token: process.env.AP_TRY_TOKEN, email: 'dev@ap.com', password: '12345678' })
        expect(upgradeCheckTry.parseArgs({ argv: ['--entry', 'a.md', '--url', 'http://localhost:3000/', '--token', 't'] })?.url).toBe('http://localhost:3000')
        expect(upgradeCheckTry.parseArgs({ argv: ['--url', 'http://localhost:3000'] })).toBeNull()
        expect(upgradeCheckTry.parseArgs({ argv: ['--entry', '--url'] })).toBeNull()
    })

    it('prints the status and one line per finding', () => {
        expect(upgradeCheckTry.describeResult({ entryId: 'teams-bot', result: { noteId: 'try', status: 'pass', findings: [] } })).toBe('teams-bot: pass')
        expect(upgradeCheckTry.describeResult({
            entryId: 'teams-bot',
            result: { noteId: 'try', status: 'affected', findings: [{ detail: 'Step "Send" uses @activepieces/piece-microsoft-teams-bot 0.0.2', subject: { flowId: 'f1', stepName: 'step_1' } }] },
        })).toBe('teams-bot: affected (1 finding)\n  - Step "Send" uses @activepieces/piece-microsoft-teams-bot 0.0.2 [flowId=f1, stepName=step_1]')
    })

    it('posts the entry check to the instance with the token and prints what it matched', async () => {
        const received: unknown[] = []
        const server = Bun.serve({
            port: 0,
            async fetch(request) {
                received.push({ path: new URL(request.url).pathname, authorization: request.headers.get('authorization'), body: await request.json() })
                return Response.json({ noteId: 'try', status: 'affected', findings: [{ detail: 'AP_FLOW_WORKER_CONCURRENCY is set on the app', subject: { envVar: 'AP_FLOW_WORKER_CONCURRENCY' } }] })
            },
        })
        const file = join(dir, 'rename-flow-worker-concurrency.md')
        writeFileSync(file, `---\nid: rename-flow-worker-concurrency\ntitle: "x"\nadded: '2026-12-13'\ncheck: { schemaVersion: 1, kind: env, name: AP_FLOW_WORKER_CONCURRENCY, op: present }\n---\nBody.\n`)

        const child = Bun.spawn(['bun', 'tools/scripts/upgrade-check-try.ts', '--entry', file, '--url', `http://localhost:${server.port}`, '--token', 'dev-token'], { stdout: 'pipe', stderr: 'pipe' })
        const [stdout, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
        await server.stop()

        expect(code).toBe(0)
        expect(received).toEqual([{ path: '/api/v1/upgrades/checks/try', authorization: 'Bearer dev-token', body: { check: { schemaVersion: 1, kind: 'env', name: 'AP_FLOW_WORKER_CONCURRENCY', op: 'present' } } }])
        expect(stdout).toContain('rename-flow-worker-concurrency: affected (1 finding)')
        expect(stdout).toContain('AP_FLOW_WORKER_CONCURRENCY is set on the app [envVar=AP_FLOW_WORKER_CONCURRENCY]')
    }, 30_000)
})
