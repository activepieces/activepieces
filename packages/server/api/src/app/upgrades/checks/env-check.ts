import { isNil } from '@activepieces/core-utils'
import { UpgradeCheckEnvTarget, UpgradeEnvCheck } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { machineService } from '../../workers/machine/machine-service'
import { UpgradeCheckMatch } from './upgrade-check-types'

async function evaluate({ check, platformId, log }: { check: UpgradeEnvCheck, platformId: string, log: FastifyBaseLogger }): Promise<UpgradeCheckMatch[]> {
    const target = check.on ?? UpgradeCheckEnvTarget.ALL
    const app = target === UpgradeCheckEnvTarget.WORKERS ? [] : appMatches({ check })
    const workers = target === UpgradeCheckEnvTarget.APP ? [] : await workerMatches({ check, platformId, log })
    return [...app, ...workers]
}

function appMatches({ check }: { check: UpgradeEnvCheck }): UpgradeCheckMatch[] {
    if (!matches({ check, value: process.env[check.name] })) {
        return []
    }
    return [{ subject: {}, detail: `${check.name} ${describe({ check })} on the app` }]
}

async function workerMatches({ check, platformId, log }: { check: UpgradeEnvCheck, platformId: string, log: FastifyBaseLogger }): Promise<UpgradeCheckMatch[]> {
    if (check.op === 'absent') {
        return []
    }
    const prop = check.name.slice(ENV_PREFIX.length)
    const workers = await machineService(log).list(platformId)
    return workers
        .filter((worker) => {
            const props: Record<string, string | undefined> = { ...worker.information.workerProps }
            const value = props[prop]
            return !isNil(value) && matches({ check, value })
        })
        .map((worker) => ({
            subject: { workerId: worker.id },
            detail: `${check.name} ${describe({ check })} on worker ${worker.id}`,
        }))
}

function matches({ check, value }: { check: UpgradeEnvCheck, value: string | undefined }): boolean {
    if (isNil(value) || value.length === 0) {
        return check.op === 'absent'
    }
    switch (check.op) {
        case 'present':
            return true
        case 'absent':
            return false
        case 'in':
            return check.values.includes(value)
        case 'notIn':
            return !check.values.includes(value)
        case 'gt':
        case 'gte':
        case 'lt':
        case 'lte':
            return compare({ op: check.op, value: Number(value), threshold: check.value })
    }
}

function compare({ op, value, threshold }: { op: 'gt' | 'gte' | 'lt' | 'lte', value: number, threshold: number }): boolean {
    if (!Number.isFinite(value)) {
        return false
    }
    switch (op) {
        case 'gt':
            return value > threshold
        case 'gte':
            return value >= threshold
        case 'lt':
            return value < threshold
        case 'lte':
            return value <= threshold
    }
}

function describe({ check }: { check: UpgradeEnvCheck }): string {
    switch (check.op) {
        case 'present':
            return 'is set'
        case 'absent':
            return 'is not set'
        case 'in':
            return `is one of ${check.values.join(', ')}`
        case 'notIn':
            return `is set to a value other than ${check.values.join(', ')}`
        case 'gt':
            return `is greater than ${check.value}`
        case 'gte':
            return `is at least ${check.value}`
        case 'lt':
            return `is less than ${check.value}`
        case 'lte':
            return `is at most ${check.value}`
    }
}

const ENV_PREFIX = 'AP_'

export const envCheck = { evaluate }
