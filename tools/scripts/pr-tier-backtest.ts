import { execSync } from 'child_process'
import { PrFile, prTier, Tier } from './pr-tier'

const PATCHED_FILES = /(package\.json|bun\.lock|index\.ts|\.(test|spec)\.[cm]?[jt]sx?)$|^\.github\/workflows\//

function git({ args }: { args: string }): string {
    return execSync(`git ${args}`, { maxBuffer: 1e9 }).toString()
}

function filesOf({ sha }: { sha: string }): PrFile[] {
    return git({ args: `show --name-status --no-renames --format= ${sha}` }).trim().split('\n').filter(Boolean).map((line) => {
        const [code, filename] = line.split('\t')
        const status = code === 'A' ? 'added' : code === 'D' ? 'removed' : 'modified'
        const patch = PATCHED_FILES.test(filename) && status !== 'removed' ? git({ args: `show --format= ${sha} -- '${filename}'` }) : undefined
        return { filename, status, patch }
    })
}

function main(): void {
    const since = process.argv[2] ?? '3 months ago'
    const shas = git({ args: `log origin/main --first-parent --no-merges --since='${since}' --format=%h` }).trim().split('\n').filter(Boolean)
    const results = shas.map((sha) => ({ sha, subject: git({ args: `log -1 --format=%s ${sha}` }).trim(), result: prTier.classify({ files: filesOf({ sha }) }) }))
    const counts = Object.groupBy(results, ({ result }) => result.tier)
    const share = (tier: Tier): string => `${tier} ${counts[tier]?.length ?? 0} (${Math.round(100 * (counts[tier]?.length ?? 0) / results.length)}%)`
    console.log(`${results.length} PRs since ${since}: ${TIERS.map(share).join(', ')}`)
    const highReasons = Object.groupBy((counts['tier-high'] ?? []).map(({ result }) => result.reasons[0].split(': ').at(-1) ?? ''), (reason) => reason)
    for (const [reason, items] of Object.entries(highReasons).sort((a, b) => (b[1]?.length ?? 0) - (a[1]?.length ?? 0))) {
        console.log(`  ${String(items?.length).padStart(4)}  ${reason}`)
    }
    if (process.argv.includes('--list')) {
        for (const { sha, subject, result } of counts['tier-high'] ?? []) {
            console.log(`${sha} ${subject}\n        ${result.reasons[0]}`)
        }
    }
}

main()

const TIERS: Tier[] = ['tier-high', 'tier-medium', 'tier-low']
