import { z } from 'zod'
import { BreakingChangeEdition, BreakingChangeImpact, BreakingChangeInstallMethod } from '../breaking-change'

export * from './release-version'

export enum ReleaseKind {
    MINOR = 'minor',
    PATCH = 'patch',
    HOTFIX = 'hotfix',
    RC = 'rc',
}

export enum ReleaseFeedStatus {
    OK = 'ok',
    UNVERIFIED = 'unverified',
    SIGNATURE_INVALID = 'signature-invalid',
    UNREACHABLE = 'unreachable',
}

export const ReleaseTag = z.string().regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(rc|hotfix)\.(0|[1-9]\d*))?$/)

export const BreakingChange = z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    impact: z.enum(BreakingChangeImpact).optional(),
    affects: z.object({
        editions: z.array(z.enum(BreakingChangeEdition)).min(1),
        installMethods: z.array(z.enum(BreakingChangeInstallMethod)).min(1).optional(),
    }).optional(),
    check: z.record(z.string(), z.unknown()).optional(),
    body: z.string().min(1),
})

export const ReleaseMigrations = z.object({
    blocking: z.number().int().min(0),
    background: z.number().int().min(0),
    breaking: z.array(z.string()),
})

export const ReleasePieceMigration = z.object({
    piece: z.string().min(1),
    from: z.string().min(1),
    to: z.string().min(1),
    actions: z.array(z.string().min(1)).min(1).optional(),
})

export const ReleaseFeedEntry = z.object({
    tag: ReleaseTag,
    releasedAt: z.iso.datetime(),
    line: z.string().regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/),
    kind: z.enum(ReleaseKind),
    imageDigest: z.string().regex(/^sha256:[0-9a-f]{64}$/),
    avoid: z.object({
        reason: z.string().min(1),
    }).optional(),
    releaseNotes: z.string().min(1).optional(),
    migrations: ReleaseMigrations,
    breakingChanges: z.array(BreakingChange),
    pieceMigrations: z.array(ReleasePieceMigration),
    supportedUntil: z.iso.date().nullable(),
})

export const ReleaseFeed = z.array(ReleaseFeedEntry)

export const ReleaseNoteFile = z.strictObject({
    version: ReleaseTag,
    avoid: z.string().min(1).optional(),
})

export const ReleaseFeedSignature = z.object({
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    keyId: z.string().min(1),
    signature: z.base64().min(1),
})

export const GetReleaseFeedResponse = z.object({
    fetchedAt: z.iso.datetime().nullable(),
    status: z.enum(ReleaseFeedStatus),
    entries: ReleaseFeed,
})

export type BreakingChange = z.infer<typeof BreakingChange>
export type ReleaseMigrations = z.infer<typeof ReleaseMigrations>
export type ReleasePieceMigration = z.infer<typeof ReleasePieceMigration>
export type ReleaseFeedEntry = z.infer<typeof ReleaseFeedEntry>
export type ReleaseFeed = z.infer<typeof ReleaseFeed>
export type ReleaseNoteFile = z.infer<typeof ReleaseNoteFile>
export type ReleaseFeedSignature = z.infer<typeof ReleaseFeedSignature>
export type GetReleaseFeedResponse = z.infer<typeof GetReleaseFeedResponse>
