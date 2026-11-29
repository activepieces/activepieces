import { afterEach, describe, expect, it } from 'vitest'
import { system } from '../../../../../src/app/helper/system/system'
import { AppSystemProp } from '../../../../../src/app/helper/system/system-props'

const originalLocation = process.env.AP_FILE_STORAGE_LOCATION
const originalBucket = process.env.AP_S3_BUCKET

function setEnv({ location, bucket }: { location: string | undefined, bucket: string | undefined }): void {
    restore('AP_FILE_STORAGE_LOCATION', location)
    restore('AP_S3_BUCKET', bucket)
}

function restore(name: string, value: string | undefined): void {
    if (value === undefined) {
        delete process.env[name]
        return
    }
    process.env[name] = value
}

describe('FILE_STORAGE_LOCATION default', () => {
    afterEach(() => {
        setEnv({ location: originalLocation, bucket: originalBucket })
    })

    it('is DB when no bucket is set', () => {
        setEnv({ location: undefined, bucket: undefined })
        expect(system.get(AppSystemProp.FILE_STORAGE_LOCATION)).toBe('DB')
    })

    it('is DB when the bucket is blank', () => {
        setEnv({ location: undefined, bucket: ' ' })
        expect(system.get(AppSystemProp.FILE_STORAGE_LOCATION)).toBe('DB')
    })

    it('is S3 when a bucket is set', () => {
        setEnv({ location: undefined, bucket: 'my-bucket' })
        expect(system.get(AppSystemProp.FILE_STORAGE_LOCATION)).toBe('S3')
    })

    it('keeps an explicit DB with a bucket set', () => {
        setEnv({ location: 'DB', bucket: 'my-bucket' })
        expect(system.get(AppSystemProp.FILE_STORAGE_LOCATION)).toBe('DB')
    })

    it('keeps an explicit S3 without a bucket', () => {
        setEnv({ location: 'S3', bucket: undefined })
        expect(system.get(AppSystemProp.FILE_STORAGE_LOCATION)).toBe('S3')
    })
})
