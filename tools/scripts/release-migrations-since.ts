const RELEASE_TAG = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(rc|hotfix)\.(0|[1-9]\d*))?$/
const PRERELEASE_RANK = 0
const RELEASE_RANK = 1
const HOTFIX_RANK = 2

function parseTag({ tag }: { tag: string }): ParsedTag | undefined {
    const match = RELEASE_TAG.exec(tag)
    if (match === null) {
        return undefined
    }
    const rank = match[5] === undefined ? RELEASE_RANK : match[5] === 'hotfix' ? HOTFIX_RANK : PRERELEASE_RANK
    return {
        base: `${match[1]}.${match[2]}.${match[3]}`,
        core: [Number(match[1]), Number(match[2]), Number(match[3])],
        rank,
        number: match[6] === undefined ? 0 : Number(match[6]),
    }
}

function compareParsed({ a, b }: { a: ParsedTag, b: ParsedTag }): number {
    for (let i = 0; i < 3; i++) {
        if (a.core[i] !== b.core[i]) {
            return a.core[i] - b.core[i]
        }
    }
    return a.rank !== b.rank ? a.rank - b.rank : a.number - b.number
}

function previousTag({ tag, tags }: { tag: string, tags: string[] }): string | undefined {
    const current = parseTag({ tag })
    if (current === undefined) {
        throw new Error(`${tag} is not a release tag (X.Y.Z, X.Y.Z-rc.N or X.Y.Z-hotfix.N)`)
    }
    const earlier = tags
        .map((candidate) => ({ tag: candidate, parsed: parseTag({ tag: candidate }) }))
        .filter((candidate): candidate is { tag: string, parsed: ParsedTag } => candidate.parsed !== undefined && compareParsed({ a: candidate.parsed, b: current }) < 0)
        .sort((a, b) => compareParsed({ a: a.parsed, b: b.parsed }))
    const releases = earlier.filter((candidate) => candidate.parsed.rank === RELEASE_RANK)
    if (current.rank !== HOTFIX_RANK) {
        return releases.at(-1)?.tag
    }
    const sameLine = earlier.filter((candidate) => candidate.parsed.base === current.base && candidate.parsed.rank !== PRERELEASE_RANK)
    return (sameLine.at(-1) ?? releases.at(-1))?.tag
}

function addedSince({ names, previousSource }: { names: string[], previousSource: string | undefined }): string[] {
    if (previousSource === undefined) {
        return names
    }
    const identifiers = new Set(previousSource.match(/[A-Za-z_$][\w$]*/g) ?? [])
    return names.filter((name) => !identifiers.has(name))
}

export const releaseMigrationsSince = { previousTag, addedSince }

type ParsedTag = {
    base: string
    core: [number, number, number]
    rank: number
    number: number
}
