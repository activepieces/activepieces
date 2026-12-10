import { sanitizeObjectForPostgresql } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { tableV2FieldController } from './field/table-v2-field.controller'
import { tableV2RecordController } from './record/table-v2-record.controller'
import { tablesDatabase } from './store/tables-database'
import { tableV2Cleanup } from './table/table-v2-cleanup'
import { tableV2Controller } from './table/table-v2.controller'

export const tablesV2Module: FastifyPluginAsyncZod = async (app) => {
    await tableV2Cleanup(app.log).init()
    app.addHook('onClose', () => tablesDatabase.destroy())
    app.addHook('preValidation', async (request) => {
        request.body = sanitizeObjectForPostgresql(request.body)
    })
    await app.register(tableV2Controller, { prefix: '/v1/tables-v2' })
    await app.register(tableV2FieldController, { prefix: '/v1/tables-v2/:tableExternalId/fields' })
    await app.register(tableV2RecordController, { prefix: '/v1/tables-v2/:tableExternalId/records' })
}
