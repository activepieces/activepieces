import { isNil } from '@activepieces/core-utils'
import { EngineExitCode } from '@activepieces/shared'
import { flowRunProgressReporter } from './lib/helper/flow-run-progress-reporter'
import { pieceMemorySampler } from './lib/helper/piece-memory-sampler'
import { ssrfGuard } from './lib/network/ssrf-guard'
import { workerSocket } from './lib/worker-socket'

ssrfGuard.install()

const SANDBOX_ID = process.env.SANDBOX_ID
process.title = `sandbox-${SANDBOX_ID}`

if (!isNil(SANDBOX_ID)) {
    pieceMemorySampler.start().catch(() => undefined)
    workerSocket.init(SANDBOX_ID)
    flowRunProgressReporter.init()
}

process.on('uncaughtException', (error) => {
    workerSocket.sendError(error)
    process.exit(EngineExitCode.UNCAUGHT_EXCEPTION)
})

process.on('unhandledRejection', (reason) => {
    workerSocket.sendError(reason)
    process.exit(EngineExitCode.UNHANDLED_REJECTION)
})
