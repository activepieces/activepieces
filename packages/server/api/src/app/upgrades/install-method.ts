import { UpgradeInstallMethod } from '@activepieces/shared'

function detect({ env }: { env: NodeJS.ProcessEnv }): UpgradeInstallMethod {
    if (isSet({ value: env.KUBERNETES_SERVICE_HOST })) {
        return UpgradeInstallMethod.KUBERNETES
    }
    if (Object.keys(env).some((name) => name.startsWith(ECS_METADATA_PREFIX) && isSet({ value: env[name] }))) {
        return UpgradeInstallMethod.ECS
    }
    if (isSet({ value: env.NOMAD_ALLOC_ID })) {
        return UpgradeInstallMethod.NOMAD
    }
    return env[INSTALL_METHOD_MARKER] === UpgradeInstallMethod.COMPOSE ? UpgradeInstallMethod.COMPOSE : UpgradeInstallMethod.OTHER
}

function isSet({ value }: { value: string | undefined }): boolean {
    return value !== undefined && value.length > 0
}

const ECS_METADATA_PREFIX = 'ECS_CONTAINER_METADATA_URI'
const INSTALL_METHOD_MARKER = 'AP_INSTALL_METHOD'

export const installMethod = { detect }
