import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { tableV2Cleanup } from './table/table-v2-cleanup'

export const tablesV2Module: FastifyPluginAsyncZod = async (app) => {
    await tableV2Cleanup(app.log).init()
}
