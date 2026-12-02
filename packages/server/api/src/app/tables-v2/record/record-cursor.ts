import { deepEquals, isNil, omit, TableV2SortKey, tryCatchSync } from '@activepieces/shared'
import { z } from 'zod'
import { atob, btoa, paginationHelper } from '../../helper/pagination/pagination-utils'
import { CursorResult } from '../../helper/pagination/paginator'
import { DataPageRow, DataRow } from '../store/data-table-dml'
import { CursorStartAfterValues, DataPagePosition, PageDirection } from '../store/data-table-order'
import { tableV2Errors } from '../table-v2-errors'

function decode({ encodedCursor, request }: DecodeParams): DataPagePosition {
    const { nextCursor, previousCursor } = paginationHelper.decodeCursor(encodedCursor)
    const cursor = nextCursor ?? previousCursor
    if (isNil(cursor)) {
        throw tableV2Errors.invalidCursor()
    }
    const { data: json } = tryCatchSync(() => JSON.parse(atob(cursor)))
    const parsed = CursorParam.safeParse(json)
    if (!parsed.success || !compareCursorAndRequestParams({ cursorParam: parsed.data, request })) {
        throw tableV2Errors.invalidCursor()
    }
    return {
        direction: isNil(nextCursor) ? PageDirection.PREVIOUS : PageDirection.NEXT,
        cursorStartAfterValues: {
            fieldValues: parsed.data.sort.map((key) => key.value),
            created: parsed.data.created ?? null,
            seq: parsed.data.seq,
        },
    }
}

function toPage({ pageRows, limit, position, request }: ToPageParams): Page {
    const direction = position?.direction ?? PageDirection.NEXT
    const hasMore = pageRows.length > limit
    const rowsOnPage = pageRows.slice(0, limit)
    const rowsInOrder = direction === PageDirection.PREVIOUS ? rowsOnPage.reverse() : rowsOnPage
    const first = rowsInOrder[0]
    const last = rowsInOrder[rowsInOrder.length - 1]
    const hasNext = direction === PageDirection.NEXT ? hasMore : true
    const hasPrevious = direction === PageDirection.PREVIOUS ? hasMore : !isNil(position)
    return {
        rows: rowsInOrder.map((pageRow) => pageRow.row),
        cursor: {
            afterCursor: hasNext && !isNil(last) ? encode({ cursorStartAfterValues: last.cursorStartAfterValues, request }) : null,
            beforeCursor: hasPrevious && !isNil(first) ? encode({ cursorStartAfterValues: first.cursorStartAfterValues, request }) : null,
        },
    }
}

function encode({ cursorStartAfterValues, request }: { cursorStartAfterValues: CursorStartAfterValues, request: CursorRequest }): string {
    const cursorParam: CursorParam = {
        tableExternalId: request.tableExternalId,
        sort: request.sort.map((key, index) => ({ fieldExternalId: key.fieldExternalId, order: key.order, value: cursorStartAfterValues.fieldValues[index] ?? null })),
        ...(isNil(cursorStartAfterValues.created) ? {} : { created: cursorStartAfterValues.created }),
        seq: cursorStartAfterValues.seq,
    }
    return btoa(JSON.stringify(cursorParam))
}

function compareCursorAndRequestParams({ cursorParam, request }: CursorCheckParams): boolean {
    const hasSameSortKeys = deepEquals({ a: cursorParam.sort.map((key) => omit(key, ['value'])), b: request.sort })
    const hasCreatedWhenUnsorted = request.sort.length > 0 || !isNil(cursorParam.created)
    return cursorParam.tableExternalId === request.tableExternalId
        && hasSameSortKeys
        && hasCreatedWhenUnsorted
}

const CursorParam = z.object({
    tableExternalId: z.string(),
    sort: z.array(TableV2SortKey.extend({ value: z.string().nullable() })),
    created: z.string().optional(),
    seq: z.string(),
})

export const recordCursor = {
    decode,
    toPage,
}

export type CursorRequest = {
    tableExternalId: string
    sort: TableV2SortKey[]
}

type CursorParam = z.infer<typeof CursorParam>

type CursorCheckParams = {
    cursorParam: CursorParam
    request: CursorRequest
}

type DecodeParams = {
    encodedCursor: string
    request: CursorRequest
}

type ToPageParams = {
    pageRows: DataPageRow[]
    limit: number
    position: DataPagePosition | null
    request: CursorRequest
}

type Page = {
    rows: DataRow[]
    cursor: CursorResult
}
