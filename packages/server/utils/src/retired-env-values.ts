export const retiredEnvValues = {
    find({ env }: FindParams): RetiredEnvValue[] {
        return RETIRED_ENV_VALUES.filter((retired) => retired.isSet(env)).map(({ name, value, replacement }) => ({ name, value, replacement }))
    },
    assertNoneSet({ env }: FindParams): void {
        const found = retiredEnvValues.find({ env })
        if (found.length === 0) {
            return
        }
        const details = found.map(({ name, value, replacement }) => `${name}=${value} is no longer supported, use ${replacement}`).join('; ')
        throw new Error(`Retired environment values found: ${details}`)
    },
}

const RETIRED_ENV_VALUES: RetiredEnvRule[] = [
    {
        name: 'AP_EXECUTION_MODE',
        value: 'SANDBOXED',
        replacement: 'AP_EXECUTION_MODE=SANDBOX_PROCESS',
        isSet: (env) => env['AP_EXECUTION_MODE'] === 'SANDBOXED',
    },
    {
        name: 'AP_DB_TYPE',
        value: 'SQLITE3',
        replacement: 'AP_DB_TYPE=PGLITE',
        isSet: (env) => env['AP_DB_TYPE'] === 'SQLITE3',
    },
    {
        name: 'AP_QUEUE_MODE',
        value: 'MEMORY',
        replacement: 'AP_REDIS_TYPE=MEMORY',
        isSet: (env) => env['AP_QUEUE_MODE'] === 'MEMORY' && env['AP_REDIS_TYPE'] !== 'MEMORY',
    },
]

type FindParams = {
    env: Record<string, string | undefined>
}

type RetiredEnvValue = {
    name: string
    value: string
    replacement: string
}

type RetiredEnvRule = RetiredEnvValue & {
    isSet: (env: Record<string, string | undefined>) => boolean
}
