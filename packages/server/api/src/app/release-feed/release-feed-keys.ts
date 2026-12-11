export const RELEASE_FEED_PUBLIC_KEYS: ReleaseFeedPublicKey[] = [
    {
        keyId: 'feed-2026-12',
        publicKeyPem: '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA79nmSmxZMmunFxUMj18aW1HV3YNUNMXucrEF6PCetZQ=\n-----END PUBLIC KEY-----\n',
    },
    {
        keyId: 'feed-next-2026-12',
        publicKeyPem: '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAdSInA1NQHlD60gRhYkfpzzSrKYRyUEWpyxtuDrKPr4Y=\n-----END PUBLIC KEY-----\n',
    },
]

export type ReleaseFeedPublicKey = {
    keyId: string
    publicKeyPem: string
}
