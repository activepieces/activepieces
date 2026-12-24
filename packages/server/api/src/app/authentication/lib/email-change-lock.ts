export const emailChangeLock = {
    key({ identityId }: EmailChangeLockKeyParams): string {
        return `email-change-${identityId}`
    },
    timeoutInSeconds: 15,
}

type EmailChangeLockKeyParams = {
    identityId: string
}
