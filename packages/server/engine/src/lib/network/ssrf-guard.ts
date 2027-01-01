import { isIP } from 'node:net'
import { ssrfIpClassifier } from '@activepieces/core-utils'
import { NetworkMode } from '@activepieces/shared'
import { installDnsLookupGuard } from './dns-lookup-guard'
import { installSocketConnectGuard } from './socket-connect-guard'

let currentGuard: ActiveGuard | null = null

export const ssrfGuard = {
    install(options: InstallOptions = {}): void {
        currentGuard?.uninstall()
        currentGuard = null

        if (!isGuardEnabled(options)) {
            currentGuard = { enabled: false, policy: DISABLED_POLICY, uninstall: () => undefined }
            return
        }

        const policy = buildGuardPolicy(options)
        // Best-effort, in-process only: DNS first so hostname targets fail at resolve
        // time before Socket.connect ever sees them; the socket guard then catches raw
        // IP connects. These JS monkeypatches stop accidental SSRF (a piece naively
        // fetching a user-supplied internal URL) but are NOT a boundary against
        // malicious code (worker_threads / process.binding / native addons bypass them).
        const uninstalls = [
            installDnsLookupGuard(policy),
            installSocketConnectGuard(policy),
        ]
        currentGuard = {
            enabled: true,
            policy,
            uninstall: () => [...uninstalls].reverse().forEach((fn) => fn()),
        }
    },
    uninstall(): void {
        currentGuard?.uninstall()
        currentGuard = null
    },
    isBlockedIp(ip: string): boolean {
        return ssrfIpClassifier.isBlockedIp({ ip, allowList: currentGuard?.policy.allowList ?? [] })
    },
    isEnabled(): boolean {
        return currentGuard?.enabled ?? false
    },
}

function isGuardEnabled(options: InstallOptions): boolean {
    return options.enabled ?? process.env['AP_NETWORK_MODE'] === NetworkMode.STRICT
}

function buildGuardPolicy(options: InstallOptions): GuardPolicy {
    return {
        allowList: options.allowList ?? splitCsv(process.env['AP_SSRF_ALLOW_LIST']),
        allowedLoopbackPorts: new Set(options.allowedLoopbackPorts ?? readSandboxRpcPortFromEnv()),
        allowedInternalApi: parseInternalApiUrl(options.internalApiUrl ?? process.env['AP_INTERNAL_API_URL']),
    }
}

function readSandboxRpcPortFromEnv(): number[] {
    const rpcPort = parseInt(process.env['AP_SANDBOX_WS_PORT'] ?? '', 10)
    return Number.isFinite(rpcPort) ? [rpcPort] : []
}

function parseInternalApiUrl(raw: string | undefined): AllowedInternalApi | null {
    if (!raw) return null
    try {
        const parsed = new URL(raw)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
        const hostname = normalizeHostname(parsed.hostname)
        if (!hostname) return null
        const port = parsed.port
            ? parseInt(parsed.port, 10)
            : (parsed.protocol === 'https:' ? 443 : 80)
        if (!Number.isFinite(port) || port <= 0 || port > 65535) return null
        const resolvedIps = new Set<string>()
        if (isIP(hostname) !== 0) {
            resolvedIps.add(normalizeIp(hostname))
        }
        return { hostname, port, resolvedIps }
    }
    catch {
        return null
    }
}

export function normalizeHostname(hostname: string): string {
    const lower = hostname.trim().toLowerCase()
    const unwrapped = lower.startsWith('[') && lower.endsWith(']') ? lower.slice(1, -1) : lower
    return unwrapped.replace(/\.$/, '')
}

export function normalizeIp(ip: string): string {
    const normalized = normalizeHostname(ip)
    return normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized
}

function splitCsv(raw: string | undefined): string[] {
    if (!raw) return []
    return raw.split(',').map((s) => s.trim()).filter(Boolean)
}

const DISABLED_POLICY: GuardPolicy = {
    allowList: [],
    allowedLoopbackPorts: new Set(),
    allowedInternalApi: null,
}

export type AllowedInternalApi = {
    hostname: string
    port: number
    resolvedIps: Set<string>
}

export type GuardPolicy = {
    allowList: string[]
    allowedLoopbackPorts: Set<number>
    allowedInternalApi: AllowedInternalApi | null
}

export type UninstallFn = () => void

type InstallOptions = {
    enabled?: boolean
    allowList?: string[]
    allowedLoopbackPorts?: number[]
    internalApiUrl?: string
}

type ActiveGuard = {
    enabled: boolean
    policy: GuardPolicy
    uninstall: UninstallFn
}
