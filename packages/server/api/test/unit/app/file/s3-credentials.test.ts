import { describe, expect, it } from 'vitest'
import { s3Credentials } from '../../../../src/app/file/s3-credentials'

describe('s3Credentials.resolve', () => {
    it('uses static keys when both are set', () => {
        expect(s3Credentials.resolve({ useIrsa: false, accessKeyId: 'id', secretAccessKey: 'secret' }))
            .toEqual({ type: 'static', accessKeyId: 'id', secretAccessKey: 'secret' })
    })

    it('uses the default credential chain when no key is set', () => {
        expect(s3Credentials.resolve({ useIrsa: false, accessKeyId: undefined, secretAccessKey: undefined }))
            .toEqual({ type: 'default-chain' })
    })

    it('keeps the default credential chain when IRSA is forced alongside keys', () => {
        expect(s3Credentials.resolve({ useIrsa: true, accessKeyId: 'id', secretAccessKey: 'secret' }))
            .toEqual({ type: 'default-chain' })
    })

    it('reports the missing key when only the access key id is set', () => {
        expect(s3Credentials.resolve({ useIrsa: false, accessKeyId: 'id', secretAccessKey: undefined }))
            .toEqual({ type: 'incomplete', missing: 'S3_SECRET_ACCESS_KEY' })
    })

    it('reports the missing key when only the secret is set', () => {
        expect(s3Credentials.resolve({ useIrsa: false, accessKeyId: undefined, secretAccessKey: 'secret' }))
            .toEqual({ type: 'incomplete', missing: 'S3_ACCESS_KEY_ID' })
    })
})
