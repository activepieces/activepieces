import { createHash, createPublicKey, verify } from 'node:crypto'
import { isNil, tryCatchSync } from '@activepieces/core-utils'
import { ReleaseFeedSignature } from '@activepieces/shared'
import { ReleaseFeedPublicKey } from './release-feed-keys'

function sha256Hex({ bytes }: { bytes: Buffer }): string {
    return createHash('sha256').update(bytes).digest('hex')
}

function check({ feed, signatureFile, keys }: CheckParams): ReleaseFeedSignatureCheck {
    if (isNil(signatureFile)) {
        return ReleaseFeedSignatureCheck.MISMATCH
    }
    const { data: json } = tryCatchSync<unknown>(() => JSON.parse(signatureFile.toString('utf-8')))
    const signature = ReleaseFeedSignature.safeParse(json)
    if (!signature.success || signature.data.sha256 !== sha256Hex({ bytes: feed })) {
        return ReleaseFeedSignatureCheck.MISMATCH
    }
    const key = keys.find((candidate) => candidate.keyId === signature.data.keyId)
    if (isNil(key)) {
        return ReleaseFeedSignatureCheck.INVALID
    }
    const { data: valid } = tryCatchSync(() => verify(null, feed, createPublicKey(key.publicKeyPem), Buffer.from(signature.data.signature, 'base64')))
    return valid === true ? ReleaseFeedSignatureCheck.VERIFIED : ReleaseFeedSignatureCheck.INVALID
}

export const releaseFeedSignature = { check, sha256Hex }

export enum ReleaseFeedSignatureCheck {
    VERIFIED = 'verified',
    MISMATCH = 'mismatch',
    INVALID = 'invalid',
}

type CheckParams = {
    feed: Buffer
    signatureFile: Buffer | null
    keys: ReleaseFeedPublicKey[]
}
