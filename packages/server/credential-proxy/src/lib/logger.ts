import { ApLogger, apVersionUtil, evlogSetup } from '@activepieces/server-utils'

export const proxyLogger = {
    init(env: NodeJS.ProcessEnv): ApLogger {
        return evlogSetup.init({
            params: {
                serviceName: SERVICE_NAME,
                version: apVersionUtil.getCurrentRelease(),
                environment: env['AP_ENVIRONMENT'],
                logLevel: env['AP_LOG_LEVEL'] || 'info',
                logPretty: env['AP_LOG_PRETTY'] === 'true',
                drainConfig: {
                    serviceName: SERVICE_NAME,
                    hyperdxToken: env['AP_HYPERDX_TOKEN'],
                    axiomToken: env['AP_AXIOM_TOKEN'],
                    axiomDataset: env['AP_AXIOM_DATASET'],
                    lokiUrl: env['AP_LOKI_URL'],
                    lokiUsername: env['AP_LOKI_USERNAME'],
                    lokiPassword: env['AP_LOKI_PASSWORD'],
                    betterstackToken: env['AP_BETTERSTACK_TOKEN'],
                    betterstackHost: env['AP_BETTERSTACK_HOST'],
                    otlpEnabled: env['AP_OTEL_ENABLED'] === 'true',
                    fileEnabled: false,
                },
            },
        })
    },
}

const SERVICE_NAME = 'activepieces-credential-proxy'
