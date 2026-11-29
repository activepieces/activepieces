import { isNil } from '@activepieces/core-utils'

export const s3Credentials = {
    resolve({ useIrsa, accessKeyId, secretAccessKey }: ResolveParams): S3CredentialsChoice {
        if (useIrsa) {
            return { type: 'default-chain' }
        }
        if (isNil(accessKeyId) && isNil(secretAccessKey)) {
            return { type: 'default-chain' }
        }
        if (isNil(accessKeyId)) {
            return { type: 'incomplete', missing: 'S3_ACCESS_KEY_ID' }
        }
        if (isNil(secretAccessKey)) {
            return { type: 'incomplete', missing: 'S3_SECRET_ACCESS_KEY' }
        }
        return { type: 'static', accessKeyId, secretAccessKey }
    },
}

type ResolveParams = {
    useIrsa: boolean
    accessKeyId: string | undefined
    secretAccessKey: string | undefined
}

export type S3CredentialsChoice =
    | { type: 'default-chain' }
    | { type: 'static', accessKeyId: string, secretAccessKey: string }
    | { type: 'incomplete', missing: 'S3_ACCESS_KEY_ID' | 'S3_SECRET_ACCESS_KEY' }
