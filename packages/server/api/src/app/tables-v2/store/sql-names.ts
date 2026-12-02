import { ApId } from '@activepieces/shared'
import { CURSOR_SELECT_PREFIX } from '../../helper/pagination/paginator'

function quoteIdentifier(name: string): string {
    return `"${name.replaceAll('"', '""')}"`
}

function dataTable(tableId: string): string {
    return `${quoteIdentifier(DATA_TABLE_SCHEMA)}.${quoteIdentifier(dataTableName(tableId))}`
}

function dataTablePath(tableId: string): string {
    return `${DATA_TABLE_SCHEMA}.${dataTableName(tableId)}`
}

function dataTableCreatedSeqIndex(tableId: string): string {
    return quoteIdentifier(`${dataTableName(tableId)}_created_seq`)
}

function field(fieldId: string): string {
    return quoteIdentifier(fieldName(fieldId))
}

function fieldName(fieldId: string): string {
    return `${FIELD_NAME_PREFIX}${assertServerId(fieldId)}`
}

function optionJoinAlias(fieldId: string): string {
    return quoteIdentifier(optionJoinAliasName(fieldId))
}

function optionJoinAliasName(fieldId: string): string {
    return `${OPTION_JOIN_ALIAS_PREFIX}${assertServerId(fieldId)}`
}

function cursorAlias(suffix: string): string {
    return `${CURSOR_SELECT_PREFIX}${suffix}`
}

function escapeLikePattern(text: string): string {
    return text.replace(/[\\%_]/g, (character) => `\\${character}`)
}

function isDataTableName(name: string): boolean {
    return DATA_TABLE_NAME_PATTERN.test(name)
}

function tableIdOfDataTableName(name: string): string | null {
    return isDataTableName(name) ? name.slice(DATA_TABLE_PREFIX.length) : null
}

function dataTableName(tableId: string): string {
    return `${DATA_TABLE_PREFIX}${assertServerId(tableId)}`
}

function assertServerId(id: string): string {
    if (!ApId.safeParse(id).success) {
        throw new Error(`Refused to build SQL with an id that is not a server id: ${JSON.stringify(id)}`)
    }
    return id
}

const DATA_TABLE_SCHEMA = 'public' as const
const DATA_ROW_ALIAS = 'r' as const 
const DATA_TABLE_PREFIX = 'ut_' as const
const FIELD_NAME_PREFIX = 'c_' as const
const OPTION_JOIN_ALIAS_PREFIX = 'o_' as const
const OPTION_TABLE = 'table_v2_field_option' as const
const DATA_TABLE_NAME_PATTERN = /^ut_[0-9A-Za-z]{21}$/

export const sqlNames = {
    escapeLikePattern,
    quoteIdentifier,
    dataTable,
    dataTablePath,
    dataTableCreatedSeqIndex,
    field,
    fieldName,
    optionJoinAlias,
    cursorAlias,
    optionJoinAliasName,
    isDataTableName,
    tableIdOfDataTableName,
    DATA_TABLE_SCHEMA,
    DATA_TABLE_PREFIX,
    DATA_ROW_ALIAS,
    OPTION_TABLE,
}
