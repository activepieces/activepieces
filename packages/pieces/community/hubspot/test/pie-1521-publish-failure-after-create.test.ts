import { afterEach, describe, expect, it, vi } from 'vitest'
import { httpClient, HttpRequest } from '@activepieces/pieces-common'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { createBlogPostAction } from '../src/lib/actions/create-blog-post'
import { createPageAction } from '../src/lib/actions/create-page'

const auth = hubspotTestKit.testAuth
const run = ({ action, propsValue }: { action: object; propsValue: Record<string, unknown> }) => hubspotTestKit.runAction({ action, propsValue })

function mockHttp(): HttpRequest[] {
    const requests: HttpRequest[] = []
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
        requests.push(request)
        if (request.url.endsWith('/publish-action')) {
            throw new Error('publish refused')
        }
        return { status: 201, headers: {}, body: { id: '555' } }
    })
    return requests
}

afterEach(() => {
    vi.restoreAllMocks()
})

describe('PIE-1521 publish failure after a successful create', () => {
    it('Create Blog Post names the created post and does not hide the failure', async () => {
        const requests = mockHttp()
        await expect(run({ action: createBlogPostAction, propsValue: { contentGroupId: '1', authorId: '2', status: 'PUBLISHED', slug: 's', title: 't', body: 'b' } })).rejects.toThrow(/created \(ID 555\).*publish refused/)
        expect(requests.filter((r) => r.method === 'POST' && r.url.endsWith('/blog-posts'))).toHaveLength(1)
    })
    it('Create Blog Post without image or meta sends neither', async () => {
        const requests = mockHttp()
        await run({ action: createBlogPostAction, propsValue: { contentGroupId: '1', authorId: '2', status: 'DRAFT', slug: 's', title: 't', body: 'b' } })
        expect(requests[0].body).not.toHaveProperty('use_featured_image')
        expect(requests[0].body).not.toHaveProperty('featured_image')
        expect(requests[0].body).not.toHaveProperty('meta_description')
    })
    it('Create Page names the created page', async () => {
        mockHttp()
        await expect(run({ action: createPageAction, propsValue: { pageType: 'landing_page', pageTitle: 't', internalPageName: 'n', templatePath: 'x', state: 'PUBLISHED_OR_SCHEDULED' } })).rejects.toThrow(/page was created \(ID 555\)/)
    })
})
