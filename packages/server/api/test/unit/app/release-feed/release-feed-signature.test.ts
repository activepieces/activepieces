import { createHash, createPublicKey, generateKeyPairSync, KeyObject, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { RELEASE_FEED_PUBLIC_KEYS, ReleaseFeedPublicKey } from '../../../../src/app/release-feed/release-feed-keys'
import { releaseFeedSignature, ReleaseFeedSignatureCheck } from '../../../../src/app/release-feed/release-feed-signature'

const current = generateKeyPairSync('ed25519')
const next = generateKeyPairSync('ed25519')
const stranger = generateKeyPairSync('ed25519')

const KEYS: ReleaseFeedPublicKey[] = [
    publicKey({ keyId: 'current', key: current.publicKey }),
    publicKey({ keyId: 'next', key: next.publicKey }),
]

const FEED = Buffer.from(JSON.stringify([{ tag: '0.94.0' }], null, 2) + '\n')

describe('releaseFeedSignature.check', () => {
    it('verifies a feed signed with an embedded key', () => {
        const signatureFile = signatureFor({ feed: FEED, keyId: 'current', privateKey: current.privateKey })

        expect(releaseFeedSignature.check({ feed: FEED, signatureFile, keys: KEYS })).toBe(ReleaseFeedSignatureCheck.VERIFIED)
    })

    it('verifies a feed signed with the next key, so the key can rotate', () => {
        const signatureFile = signatureFor({ feed: FEED, keyId: 'next', privateKey: next.privateKey })

        expect(releaseFeedSignature.check({ feed: FEED, signatureFile, keys: KEYS })).toBe(ReleaseFeedSignatureCheck.VERIFIED)
    })

    it('rejects a feed with one changed byte whose signature file claims its sha256', () => {
        const tampered = Buffer.from(FEED)
        tampered[tampered.indexOf('4')] = '5'.charCodeAt(0)
        const original = JSON.parse(signatureFor({ feed: FEED, keyId: 'current', privateKey: current.privateKey }).toString('utf-8'))
        const signatureFile = Buffer.from(JSON.stringify({ ...original, sha256: sha256Hex({ bytes: tampered }) }))

        expect(releaseFeedSignature.check({ feed: tampered, signatureFile, keys: KEYS })).toBe(ReleaseFeedSignatureCheck.INVALID)
    })

    it('rejects a feed signed with a key the image does not embed', () => {
        const signatureFile = signatureFor({ feed: FEED, keyId: 'current', privateKey: stranger.privateKey })

        expect(releaseFeedSignature.check({ feed: FEED, signatureFile, keys: KEYS })).toBe(ReleaseFeedSignatureCheck.INVALID)
    })

    it('rejects a signature with an unknown keyId', () => {
        const signatureFile = signatureFor({ feed: FEED, keyId: 'retired', privateKey: current.privateKey })

        expect(releaseFeedSignature.check({ feed: FEED, signatureFile, keys: KEYS })).toBe(ReleaseFeedSignatureCheck.INVALID)
    })

    it('takes the retry path, not the invalid path, when the sha256 does not match the feed', () => {
        const signatureFile = signatureFor({ feed: Buffer.from('[]\n'), keyId: 'current', privateKey: current.privateKey })

        expect(releaseFeedSignature.check({ feed: FEED, signatureFile, keys: KEYS })).toBe(ReleaseFeedSignatureCheck.MISMATCH)
    })

    it('takes the retry path when the signature file is missing or not a signature', () => {
        expect(releaseFeedSignature.check({ feed: FEED, signatureFile: null, keys: KEYS })).toBe(ReleaseFeedSignatureCheck.MISMATCH)
        expect(releaseFeedSignature.check({ feed: FEED, signatureFile: Buffer.from('<Error>NoSuchKey</Error>'), keys: KEYS })).toBe(ReleaseFeedSignatureCheck.MISMATCH)
    })
})

describe('RELEASE_FEED_PUBLIC_KEYS', () => {
    it('embeds the current and next production keys as Ed25519 public keys', () => {
        expect(RELEASE_FEED_PUBLIC_KEYS.map((key) => key.keyId)).toEqual(['feed-2026-12', 'feed-next-2026-12'])
        for (const key of RELEASE_FEED_PUBLIC_KEYS) {
            const parsed = createPublicKey(key.publicKeyPem)
            expect(parsed.type).toBe('public')
            expect(parsed.asymmetricKeyType).toBe('ed25519')
        }
    })

    it('rejects a feed signed by a key generated in the test, since it is not a production key', () => {
        const signatureFile = signatureFor({ feed: FEED, keyId: 'feed-2026-12', privateKey: current.privateKey })

        expect(releaseFeedSignature.check({ feed: FEED, signatureFile, keys: RELEASE_FEED_PUBLIC_KEYS })).toBe(ReleaseFeedSignatureCheck.INVALID)
    })
})

function publicKey({ keyId, key }: { keyId: string, key: KeyObject }): ReleaseFeedPublicKey {
    return { keyId, publicKeyPem: key.export({ type: 'spki', format: 'pem' }).toString() }
}

function signatureFor({ feed, keyId, privateKey }: { feed: Buffer, keyId: string, privateKey: KeyObject }): Buffer {
    return Buffer.from(JSON.stringify({ sha256: sha256Hex({ bytes: feed }), keyId, signature: sign(null, feed, privateKey).toString('base64') }))
}

function sha256Hex({ bytes }: { bytes: Buffer }): string {
    return createHash('sha256').update(bytes).digest('hex')
}
