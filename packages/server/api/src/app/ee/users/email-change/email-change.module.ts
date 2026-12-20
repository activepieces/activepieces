import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { emailChangeController } from './email-change.controller'

export const emailChangeModule: FastifyPluginAsyncZod = async (app) => {
    await app.register(emailChangeController, { prefix: '/v1/users/me/email-change' })
}
