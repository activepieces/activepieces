import semver from 'semver'
import { UpgradeCheckKind, UpgradeCheckNode } from './upgrade-check'

function problems({ check }: { check: UpgradeCheckNode }): string[] {
    return nodeProblems({ node: check, path: 'check' })
}

function nodeProblems({ node, path }: { node: UpgradeCheckNode, path: string }): string[] {
    switch (node.kind) {
        case UpgradeCheckKind.ALL_OF:
        case UpgradeCheckKind.ANY_OF:
            return node.checks.flatMap((child, index) => nodeProblems({ node: child, path: `${path}.checks.${index}` }))
        case UpgradeCheckKind.STEPS:
            return semver.validRange(node.versionRange) === null ? [`${path}.versionRange: "${node.versionRange}" is not a semver range`] : []
        case UpgradeCheckKind.CODE:
            return isValidPattern({ pattern: node.pattern }) ? [] : [`${path}.pattern: "${node.pattern}" is not a valid regular expression`]
        case UpgradeCheckKind.INFRA:
            return node.probe === 'version' && semver.coerce(node.min) === null ? [`${path}.min: "${node.min}" is not a version`] : []
        case UpgradeCheckKind.ROWS:
        case UpgradeCheckKind.ENV:
        case UpgradeCheckKind.CONNECTIONS:
            return []
    }
}

function isValidPattern({ pattern }: { pattern: string }): boolean {
    try {
        new RegExp(pattern)
        return true
    }
    catch {
        return false
    }
}

export const upgradeCheckValidation = { problems }
