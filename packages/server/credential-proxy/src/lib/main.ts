import { evlogSetup } from '@activepieces/server-utils'
import { certificateAuthority } from './ca/certificate-authority'
import { proxyConfig } from './config'
import { grantResolver } from './grants/grant-resolver'
import { proxyLogger } from './logger'
import { egressGuard } from './network/egress-guard'
import { proxyServer } from './server/proxy-server'

const log = proxyLogger.init(process.env)

process.on('uncaughtException', (error) => exitWith({ error, message: 'Uncaught exception in credential proxy' }))
process.on('unhandledRejection', (error) => exitWith({ error, message: 'Unhandled rejection in credential proxy' }))

async function main(): Promise<void> {
    const config = proxyConfig.load(process.env)
    const server = await proxyServer.start({
        config,
        ca: await certificateAuthority.create({ operatorCa: config.operatorCa }),
        grants: grantResolver.create({ apiUrl: config.apiUrl, secret: config.secret, log }),
        guard: egressGuard.create({ blockPrivateNetworks: config.blockPrivateNetworks, allowList: config.ssrfAllowList }),
        log,
    })
    log.info({ port: server.port, apiUrl: config.apiUrl, blockPrivateNetworks: config.blockPrivateNetworks }, 'Credential proxy listening')

    const shutdown = (): void => {
        server.close().then(() => evlogSetup.flush()).catch(() => undefined).finally(() => process.exit(0))
    }
    process.on('SIGINT', shutdown)
    process.on('SIGTERM', shutdown)
}

function exitWith({ error, message }: { error: unknown, message: string }): void {
    log.error({ error }, message)
    setTimeout(() => process.exit(1), LOG_FLUSH_TIMEOUT_MS)
    evlogSetup.flush().catch(() => undefined).finally(() => process.exit(1))
}

const LOG_FLUSH_TIMEOUT_MS = 3_000

main().catch((error) => exitWith({ error, message: 'Credential proxy failed to start' }))
