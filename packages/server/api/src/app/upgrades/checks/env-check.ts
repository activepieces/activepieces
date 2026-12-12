import { isNil } from '@activepieces/core-utils'
import { MachineInformation, UpgradeCheckEnvTarget, UpgradeEnvCheck, WorkerProps } from '@activepieces/shared'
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
    return [{ subject: { envVar: check.name }, detail: `${check.name} ${describe({ check })} on the app` }]
}

async function workerMatches({ check, platformId, log }: { check: UpgradeEnvCheck, platformId: string, log: FastifyBaseLogger }): Promise<UpgradeCheckMatch[]> {
    const workers = await machineService(log).list(platformId)
    return workers.flatMap((worker): UpgradeCheckMatch[] => {
        const reading = readWorker({ check, information: worker.information })
        if (reading.kind === 'unsupported') {
            return [{ subject: { workerId: worker.id, envVar: check.name }, detail: `Worker ${worker.id} ${reading.reason}`, unsupported: true }]
        }
        if (!matches({ check, value: reading.value })) {
            return []
        }
        return [{ subject: { workerId: worker.id, envVar: check.name }, detail: `${check.name} ${describe({ check })} on worker ${worker.id}` }]
    })
}

function readWorker({ check, information }: { check: UpgradeEnvCheck, information: MachineInformation }): WorkerReading {
    const names = information.apEnvNames
    if (check.op === 'present' || check.op === 'absent') {
        if (isNil(names)) {
            return { kind: 'unsupported', reason: 'does not report which environment variables are set. Upgrade it to check this.' }
        }
        return { kind: 'value', value: names.includes(check.name) ? SET_MARKER : undefined }
    }
    const prop = REPORTED_PROPS.find((reported) => `${ENV_PREFIX}${reported}` === check.name)
    if (isNil(prop)) {
        return { kind: 'unsupported', reason: `does not report the value of ${check.name}, so it can only be checked for being set or not set.` }
    }
    if (prop === 'REUSE_SANDBOX') {
        if (isNil(names)) {
            return { kind: 'unsupported', reason: `does not report whether ${check.name} is set. Upgrade it to check this.` }
        }
        if (!names.includes(check.name)) {
            return { kind: 'value', value: undefined }
        }
    }
    return { kind: 'value', value: information.workerProps[prop] }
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
const SET_MARKER = 'set'
const REPORTED_PROPS: ReportedProp[] = ['EXECUTION_MODE', 'WORKER_CONCURRENCY', 'SANDBOX_MEMORY_LIMIT', 'REUSE_SANDBOX']

export const envCheck = { evaluate }

type ReportedProp = Exclude<keyof WorkerProps, 'version'>

type WorkerReading = { kind: 'value', value: string | undefined } | { kind: 'unsupported', reason: string }
