import { describe, expect, it, vi } from 'vitest'
import { hubspotTestKit } from './support/hubspot-test-kit'

const uploads = vi.hoisted((): { args: unknown[][] } => ({ args: [] }))

vi.mock('@hubspot/api-client', () => {
    class Client {
        files = {
            filesApi: {
                upload: async (...args: unknown[]) => {
                    uploads.args.push(args)
                    return { id: 'f1' }
                },
            },
        }
    }
    return { Client }
})

import { uploadFileAction } from '../src/lib/actions/upload-file'

const file = { filename: 'a.txt', extension: 'txt', data: Buffer.from('hi'), base64: Buffer.from('hi').toString('base64') }

describe('PIE-1433 upload to top level', () => {
    it('Folder is optional', () => {
        expect(uploadFileAction.props['folderId'].required).toBe(false)
    })
    it('an empty Folder uploads to the File Manager root', async () => {
        uploads.args = []
        await hubspotTestKit.runAction({ action: uploadFileAction, propsValue: { fileName: 'a.txt', file, accessLevel: 'PRIVATE' } })
        expect(uploads.args[0][1]).toBeUndefined()
        expect(uploads.args[0][2]).toBe('/')
    })
    it('a chosen Folder sends its id and no path', async () => {
        uploads.args = []
        await hubspotTestKit.runAction({ action: uploadFileAction, propsValue: { fileName: 'a.txt', file, accessLevel: 'PRIVATE', folderId: '123' } })
        expect(uploads.args[0][1]).toBe('123')
        expect(uploads.args[0][2]).toBeUndefined()
    })
})
