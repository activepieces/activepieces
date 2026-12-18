import { readFileSync } from 'fs'
import { basename } from 'path'
import { breakingChangesRender } from './breaking-changes-render'

async function main(): Promise<void> {
    const args = parseArgs({ argv: process.argv.slice(2) })
    if (args === null) {
        console.error(USAGE)
        process.exit(2)
    }
    const { meta } = breakingChangesRender.parseEntryFile({ fileName: basename(args.entry), text: readFileSync(args.entry, 'utf-8') })
    if (meta.check === undefined) {
        console.error(`${args.entry} has no check, so there is nothing to try.`)
        process.exit(1)
    }
    const token = args.token ?? await signIn({ url: args.url, email: args.email, password: args.password })
    const response = await fetch(`${args.url}/api/v1/upgrades/checks/try`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ check: meta.check }),
    })
    if (response.status === 404) {
        console.error(`${args.url} has no check endpoint. Run the instance with AP_ENVIRONMENT=dev and AP_EDITION=ee, from a branch that has POST /v1/upgrades/checks/try.`)
        process.exit(1)
    }
    if (!response.ok) {
        console.error(`${args.url} answered ${response.status}: ${await response.text()}`)
        process.exit(1)
    }
    const result: unknown = await response.json()
    console.log(describeResult({ entryId: meta.id, result }))
}

function parseArgs({ argv }: { argv: string[] }): TryArgs | null {
    const value = (flag: string): string | undefined => {
        const index = argv.indexOf(flag)
        const found = index === -1 ? undefined : argv[index + 1]
        return found === undefined || found.startsWith('--') ? undefined : found
    }
    const entry = value('--entry')
    if (entry === undefined) {
        return null
    }
    return {
        entry,
        url: (value('--url') ?? process.env.AP_TRY_URL ?? DEFAULT_URL).replace(/\/+$/, ''),
        token: value('--token') ?? process.env.AP_TRY_TOKEN,
        email: value('--email') ?? DEV_EMAIL,
        password: value('--password') ?? DEV_PASSWORD,
    }
}

async function signIn({ url, email, password }: { url: string, email: string, password: string }): Promise<string> {
    const response = await fetch(`${url}/api/v1/authentication/sign-in`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
    })
    const body: unknown = await response.json().catch(() => null)
    if (!response.ok || !isRecord(body) || typeof body.token !== 'string') {
        console.error(`Could not sign in to ${url} as ${email} (${response.status}). Pass --token, or --email and --password of a platform admin.`)
        process.exit(1)
    }
    return body.token
}

function describeResult({ entryId, result }: { entryId: string, result: unknown }): string {
    if (!isRecord(result) || typeof result.status !== 'string' || !Array.isArray(result.findings)) {
        return `${entryId}: unexpected answer ${JSON.stringify(result)}`
    }
    const findings = result.findings.filter(isRecord).map((finding) => `  - ${String(finding.detail)}${subjectOf({ subject: finding.subject })}`)
    return [`${entryId}: ${result.status}${findings.length === 0 ? '' : ` (${findings.length} ${findings.length === 1 ? 'finding' : 'findings'})`}`, ...findings].join('\n')
}

function subjectOf({ subject }: { subject: unknown }): string {
    if (!isRecord(subject)) {
        return ''
    }
    const parts = Object.entries(subject).filter(([, value]) => typeof value === 'string').map(([key, value]) => `${key}=${String(value)}`)
    return parts.length === 0 ? '' : ` [${parts.join(', ')}]`
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const DEFAULT_URL = 'http://localhost:4200'
const DEV_EMAIL = 'dev@ap.com'
const DEV_PASSWORD = '12345678'
const USAGE = 'Usage: bun tools/scripts/upgrade-check-try.ts --entry <entry file> [--url http://localhost:4200] [--token <platform admin token> | --email <email> --password <password>]'

export const upgradeCheckTry = { parseArgs, describeResult }

type TryArgs = {
    entry: string
    url: string
    token: string | undefined
    email: string
    password: string
}

if (import.meta.main) {
    main().catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : String(error))
        process.exit(1)
    })
}
