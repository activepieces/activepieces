import { drive_v3 } from '@googleapis/drive'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { spreadsheetIdProp } from '../src/lib/common/props'
import { isRecord } from './support/engine-context'

const DRIVE_MAX_PAGE_SIZE = 1000
const DRIVE_DEFAULT_PAGE_SIZE = 100

const driveState: { total: number, calls: ListParams[] } = { total: 0, calls: [] }

async function fakeFilesList(...args: unknown[]) {
    const params = listParams({ value: args[0] })
    driveState.calls.push(params)
    const search = /name contains '([^']*)'/.exec(params.q ?? '')?.[1]
    const matching = Array.from({ length: driveState.total }, (_, i) => ({ id: `id${i}`, name: `Sheet ${i}` }))
        .filter((file) => search === undefined || file.name.includes(search))
    const size = Math.min(params.pageSize ?? DRIVE_DEFAULT_PAGE_SIZE, DRIVE_MAX_PAGE_SIZE)
    const start = Number(params.pageToken ?? 0)
    const files = matching.slice(start, start + size)
    const nextPageToken = start + size < matching.length ? String(start + size) : undefined
    return { data: { kind: 'drive#fileList', files, nextPageToken }, status: 200 }
}

function listParams({ value }: { value: unknown }): ListParams {
    if (!isRecord(value)) return {}
    return {
        q: typeof value['q'] === 'string' ? value['q'] : undefined,
        pageSize: typeof value['pageSize'] === 'number' ? value['pageSize'] : undefined,
        pageToken: typeof value['pageToken'] === 'string' ? value['pageToken'] : undefined,
        corpora: typeof value['corpora'] === 'string' ? value['corpora'] : undefined,
    }
}

async function loadOptions({ searchValue, includeTeamDrives = false }: { searchValue?: string, includeTeamDrives?: boolean }) {
    const prop = spreadsheetIdProp('Spreadsheet', 'The spreadsheet to work in.')
    return prop.options(
        { auth: { type: 'OAUTH2', access_token: 'token', data: {}, props: {} }, includeTeamDrives },
        { searchValue },
    )
}

beforeEach(() => {
    driveState.total = 0
    driveState.calls = []
    vi.spyOn(drive_v3.Resource$Files.prototype, 'list').mockImplementation(fakeFilesList)
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('GIT-2232 Spreadsheet dropdown on accounts with many spreadsheets', () => {
    it('asks the builder for a new list on every search term', () => {
        const prop = spreadsheetIdProp('Spreadsheet', 'The spreadsheet to work in.')
        expect(prop.refreshOnSearch).toBe(true)
        expect(prop.refreshers).toEqual(['includeTeamDrives'])
    })

    it('loads one page of 1000 and says the list is partial instead of paging all of Drive', async () => {
        driveState.total = 5000
        const state = await loadOptions({})
        expect(driveState.calls).toHaveLength(1)
        expect(driveState.calls[0].pageSize).toBe(1000)
        expect(state.options).toHaveLength(1000)
        expect(state.disabled).toBe(false)
        expect(state.placeholder).toBe('Showing the first 1000 spreadsheets. Type to narrow the list.')
    })

    it('finds a spreadsheet outside the first page by name in one call', async () => {
        driveState.total = 5000
        const state = await loadOptions({ searchValue: 'Sheet 4999' })
        expect(driveState.calls).toHaveLength(1)
        expect(driveState.calls[0].q).toContain("name contains 'Sheet 4999'")
        expect(state.options).toEqual([{ label: 'Sheet 4999', value: 'id4999' }])
        expect(state.placeholder).toBeUndefined()
    })

    it('returns the whole list with no notice when it fits in one page', async () => {
        driveState.total = 150
        const state = await loadOptions({})
        expect(driveState.calls).toHaveLength(1)
        expect(state.options).toHaveLength(150)
        expect(state.placeholder).toBeUndefined()
    })

    it('keeps the shared drives switch', async () => {
        driveState.total = 3
        await loadOptions({ includeTeamDrives: true })
        await loadOptions({ includeTeamDrives: false })
        expect(driveState.calls.map((call) => call.corpora)).toEqual(['allDrives', 'user'])
    })
})

type ListParams = { q?: string, pageSize?: number, pageToken?: string, corpora?: string }
