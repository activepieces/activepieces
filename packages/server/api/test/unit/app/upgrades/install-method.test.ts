import { UpgradeInstallMethod } from '@activepieces/shared'
import { installMethod } from '../../../../src/app/upgrades/install-method'

describe('installMethod.detect', () => {
    it.each([
        ['Kubernetes', { KUBERNETES_SERVICE_HOST: '10.0.0.1' }, UpgradeInstallMethod.KUBERNETES],
        ['ECS metadata v4', { ECS_CONTAINER_METADATA_URI_V4: 'http://169.254.170.2/v4/abc' }, UpgradeInstallMethod.ECS],
        ['ECS metadata v3', { ECS_CONTAINER_METADATA_URI: 'http://169.254.170.2/v3/abc' }, UpgradeInstallMethod.ECS],
        ['Nomad', { NOMAD_ALLOC_ID: '5f1b2c3d' }, UpgradeInstallMethod.NOMAD],
        ['the Compose installer marker', { AP_INSTALL_METHOD: 'compose' }, UpgradeInstallMethod.COMPOSE],
        ['no marker', {}, UpgradeInstallMethod.OTHER],
        ['an empty marker', { KUBERNETES_SERVICE_HOST: '', NOMAD_ALLOC_ID: '' }, UpgradeInstallMethod.OTHER],
        ['an unknown installer marker', { AP_INSTALL_METHOD: 'ansible' }, UpgradeInstallMethod.OTHER],
        ['an orchestrator over the Compose marker', { KUBERNETES_SERVICE_HOST: '10.0.0.1', AP_INSTALL_METHOD: 'compose' }, UpgradeInstallMethod.KUBERNETES],
    ])('detects %s', (_name, env, expected) => {
        expect(installMethod.detect({ env })).toBe(expected)
    })
})
