import { afterEach, describe, expect, it, vi } from 'vitest'
import { httpClient, HttpRequest } from '@activepieces/pieces-common'
import { hubspotTestKit } from './support/hubspot-test-kit'
import { createMockActionContext } from '../../../framework/src/lib/test'
import { listStaticListsAction } from '../src/lib/actions/list-static-lists'

afterEach(() => {
    vi.restoreAllMocks()
})

describe('PIE-1484 List Lists returns only static lists', () => {
    it('asks HubSpot for MANUAL and SNAPSHOT lists only', async () => {
        const requests: HttpRequest[] = []
        vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
            requests.push(request)
            return { status: 200, headers: {}, body: { lists: [{ listId: '1', name: 'A', objectTypeId: '0-1', processingType: 'MANUAL' }, { listId: '2', name: 'B', objectTypeId: '0-2', processingType: 'MANUAL' }], total: 2, offset: 2, hasMore: false } }
        })
        const propsValue = {}
        const result = await listStaticListsAction.run({ ...createMockActionContext({ propsValue }), auth: hubspotTestKit.testAuth, propsValue })
        expect(requests[0].body).toEqual({ processingTypes: ['MANUAL', 'SNAPSHOT'] })
        expect(result.lists.map((list: Record<string, unknown>) => list['listId'])).toEqual(['1'])
    })
})
