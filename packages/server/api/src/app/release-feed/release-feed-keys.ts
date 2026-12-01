export const RELEASE_FEED_PUBLIC_KEYS: ReleaseFeedPublicKey[] = [
    {
        keyId: 'test-only-current-replace-before-merge',
        publicKeyPem: '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAD33BkkMgZXIupTlDfy9sxYnUZ3iQDGR4EwUhyrlJqzk=\n-----END PUBLIC KEY-----\n',
    },
    {
        keyId: 'test-only-next-replace-before-merge',
        publicKeyPem: '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA3paWTxgkMvdDFN5lBe0FdAWQZXFUBE2Wmdiq53DS+yw=\n-----END PUBLIC KEY-----\n',
    },
]

export type ReleaseFeedPublicKey = {
    keyId: string
    publicKeyPem: string
}
