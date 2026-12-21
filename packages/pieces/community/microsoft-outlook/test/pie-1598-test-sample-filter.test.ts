// C0577: testing Outlook 'New Email' (From filter) and 'New Attachment' (name filter) in the builder must
// return a sample when the mailbox has a matching message, even if it is not among the ten newest.
//
// Real code under test: newEmailTrigger.test -> pollingHelper.test (TIMEBASED, lastFetchEpochMS 0) and
// newAttachmentTrigger.test (engine TEST hook), with the real @microsoft/microsoft-graph-client.
// Stand-ins: global fetch = fake Microsoft Graph mailbox (GET /v1.0/me/mailFolders/inbox/messages and
// GET /v1.0/me/messages honouring $top, $skip/@odata.nextLink paging, Graph's default page size 10,
// newest first; GET /v1.0/me/messages/{id}/attachments). files.write = engine file uploader.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newEmailTrigger } from '../src/lib/triggers/new-email'
import { newAttachmentTrigger } from '../src/lib/triggers/new-attachment'

type Mail = { id: string, receivedDateTime: string, from: string, attachmentName?: string }

function memoryStore() {
    const data = new Map<string, string>()
    return {
        async put<T>(key: string, value: T): Promise<T> { data.set(key, JSON.stringify(value)); return value },
        async get<T>(key: string): Promise<T | null> { const raw = data.get(key); return raw === undefined ? null : (JSON.parse(raw) as T) },
        async delete(key: string): Promise<void> { data.delete(key) },
    }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('C0577 Outlook trigger test ignores matching mail beyond the ten newest', () => {
    let mails: Mail[]
    beforeEach(() => {
        mails = []
        vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
            const url = new URL(typeof input === 'string' ? input : (input as { url: string }).url)
            const att = url.pathname.match(/^\/v1\.0\/me\/messages\/([^/]+)\/attachments$/)
            if (att) {
                const m = mails.find((x) => x.id === att[1])!
                return json({ value: [{ '@odata.type': '#microsoft.graph.fileAttachment', id: `a-${m.id}`, name: m.attachmentName, contentType: 'application/pdf', size: 3, contentBytes: Buffer.from('pdf').toString('base64') }] })
            }
            if (url.pathname === '/v1.0/me/mailFolders/inbox/messages' || url.pathname === '/v1.0/me/messages') {
                const filter = url.searchParams.get('$filter') ?? ''
                let list = [...mails]
                if (filter.includes('hasAttachments eq true')) list = list.filter((m) => !!m.attachmentName)
                list.sort((a, b) => b.receivedDateTime.localeCompare(a.receivedDateTime))
                const top = Number(url.searchParams.get('$top') ?? 10)
                const skip = Number(url.searchParams.get('$skip') ?? 0)
                const body: Record<string, unknown> = {
                    value: list.slice(skip, skip + top).map((m) => ({
                        id: m.id, subject: `mail ${m.id}`, receivedDateTime: m.receivedDateTime, hasAttachments: !!m.attachmentName, parentFolderId: 'inbox',
                        from: { emailAddress: { address: m.from } }, sender: { emailAddress: { address: m.from } }, toRecipients: [{ emailAddress: { address: 'me@acme.com' } }],
                    })),
                }
                if (skip + top < list.length) {
                    const next = new URL(url.toString()); next.searchParams.set('$skip', String(skip + top)); body['@odata.nextLink'] = next.toString()
                }
                return json(body)
            }
            return json({ error: { message: `unexpected ${url}` } }, 404)
        }))
        // Yesterday the CEO wrote twice and sent two invoices; today twelve newsletters arrived after them.
        const yesterday = Date.now() - 24 * 3600_000
        mails.push({ id: 'ceo-1', from: 'ceo@acme.com', receivedDateTime: new Date(yesterday).toISOString(), attachmentName: 'invoice-1.pdf' })
        mails.push({ id: 'ceo-2', from: 'ceo@acme.com', receivedDateTime: new Date(yesterday + 60_000).toISOString(), attachmentName: 'invoice-2.pdf' })
        for (let i = 0; i < 12; i++) {
            mails.push({ id: `news-${i}`, from: 'news@vendor.com', receivedDateTime: new Date(Date.now() - 3600_000 + i * 60_000).toISOString(), attachmentName: 'newsletter.pdf' })
        }
    })
    afterEach(() => vi.unstubAllGlobals())

    const auth = { access_token: 'token', props: {} }

    it('New Email "Load data" with From = ceo@acme.com returns the CEO emails', async () => {
        const ctx = { auth, propsValue: { sender: 'ceo@acme.com' }, store: memoryStore(), files: { write: async () => 'f' } } as never
        const sample = (await newEmailTrigger.test(ctx)) as { id: string }[]
        console.log('C0577 new-email sample ids:', JSON.stringify(sample.map((m) => m.id)))
        expect(sample.map((m) => m.id)).toEqual(['ceo-2', 'ceo-1'])
    })

    it('New Attachment "Load data" with name filter "invoice" returns the invoice attachments', async () => {
        const ctx = { auth, propsValue: { attachmentNameFilter: 'invoice' }, store: memoryStore(), files: { write: async () => 'https://files/x' } } as never
        const sample = (await newAttachmentTrigger.test(ctx)) as { name: string }[]
        console.log('C0577 new-attachment sample names:', JSON.stringify(sample.map((a) => a.name)))
        expect(sample.map((a) => a.name)).toEqual(['invoice-2.pdf', 'invoice-1.pdf'])
    })
})
