function compare({ a, b }: { a: string, b: string }): number {
    const left = parse({ version: a })
    const right = parse({ version: b })
    for (let i = 0; i < 3; i++) {
        if (left.core[i] !== right.core[i]) {
            return left.core[i] - right.core[i]
        }
    }
    if (left.rank !== right.rank) {
        return left.rank - right.rank
    }
    return left.suffix.localeCompare(right.suffix, undefined, { numeric: true })
}

function parse({ version }: { version: string }): ParsedVersion {
    const dash = version.indexOf('-')
    const core = (dash === -1 ? version : version.slice(0, dash)).split('.').map(Number)
    const suffix = dash === -1 ? '' : version.slice(dash + 1)
    return { core: [core[0] ?? 0, core[1] ?? 0, core[2] ?? 0], rank: rankOf({ suffix }), suffix }
}

function rankOf({ suffix }: { suffix: string }): number {
    if (suffix.length === 0) {
        return RELEASE_RANK
    }
    return suffix.startsWith(`${HOTFIX_LABEL}.`) || suffix === HOTFIX_LABEL ? HOTFIX_RANK : PRERELEASE_RANK
}

const PRERELEASE_RANK = 0
const RELEASE_RANK = 1
const HOTFIX_RANK = 2
const HOTFIX_LABEL = 'hotfix'

export const releaseVersion = { compare }

type ParsedVersion = {
    core: [number, number, number]
    rank: number
    suffix: string
}
