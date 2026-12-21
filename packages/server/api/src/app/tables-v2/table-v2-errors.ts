import { ActivepiecesError, ErrorCode } from '@activepieces/shared'
import { QueryFailedError } from 'typeorm'

function toTableV2Error({ error, duplicateMessage }: ToTableV2ErrorParams): unknown {
    switch (postgresCodeOf(error)) {
        case LOCK_NOT_AVAILABLE:
            return tableBusy()
        case TOO_MANY_COLUMNS:
            return new ActivepiecesError({
                code: ErrorCode.TABLES_LIMIT_EXCEEDED,
                params: { message: 'This Table has used all of its column places. Copy it into a new Table to add more Fields.' },
            })
        case UNIQUE_VIOLATION:
            return conflict(duplicateMessage)
        default:
            return error
    }
}

function toRecordsError(error: unknown): unknown {
    switch (postgresCodeOf(error)) {
        case LOCK_NOT_AVAILABLE:
            return tableBusy()
        case QUERY_CANCELED:
            return new ActivepiecesError({
                code: ErrorCode.TABLES_QUERY_TIMEOUT,
                params: { message: 'This request took longer than the Tables time limit. Ask for fewer records, or try again.' },
            })
        default:
            return error
    }
}

function isLockNotAvailable(error: unknown): boolean {
    return postgresCodeOf(error) === LOCK_NOT_AVAILABLE
}

function postgresCodeOf(error: unknown): string | undefined {
    if (!(error instanceof QueryFailedError)) {
        return undefined
    }
    const driverError: unknown = error.driverError
    if (typeof driverError === 'object' && driverError !== null && 'code' in driverError && typeof driverError.code === 'string') {
        return driverError.code
    }
    return undefined
}

function tableBusy(): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.TABLES_BUSY,
        params: { message: 'This Table is busy with another change. Try again in a few seconds.' },
    })
}

function tableNotFound(externalId: string): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: { entityType: 'table', entityId: externalId },
    })
}

function isDataException(error: unknown): boolean {
    return postgresCodeOf(error)?.startsWith(DATA_EXCEPTION_CLASS) ?? false
}

function invalidListRequest(message: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.TABLES_INVALID_LIST_REQUEST, params: { message } })
}

function fieldNotInTable({ requestPart, fieldExternalId }: FieldNotInTableParams): ActivepiecesError {
    return invalidListRequest(`${requestPart}: the Field "${fieldExternalId}" is not in this Table.`)
}

function invalidCursor(): ActivepiecesError {
    return invalidListRequest('This cursor does not fit this request. Use the same Table and sort as the page it came from, or start again without a cursor.')
}

function conflict(message: string): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.VALIDATION,
        params: { message },
    })
}

const LOCK_NOT_AVAILABLE = '55P03'
const TOO_MANY_COLUMNS = '54011'
const UNIQUE_VIOLATION = '23505'
const QUERY_CANCELED = '57014'
const DATA_EXCEPTION_CLASS = '22'

export const tableV2Errors = {
    toTableV2Error,
    toRecordsError,
    isLockNotAvailable,
    tableNotFound,
    isDataException,
    invalidListRequest,
    fieldNotInTable,
    invalidCursor,
}

export enum ListRequestPart {
    FILTER = 'filter',
    SORT = 'sort',
    FIELD_EXTERNAL_IDS = 'fieldExternalIds',
}

type ToTableV2ErrorParams = {
    error: unknown
    duplicateMessage: string
}

type FieldNotInTableParams = {
    requestPart: ListRequestPart
    fieldExternalId: string
}
