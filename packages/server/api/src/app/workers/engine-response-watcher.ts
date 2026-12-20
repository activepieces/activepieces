import { apId, isNil } from '@activepieces/core-utils'
import { FastifyBaseLogger } from 'fastify'
import { pubsub } from '../helper/pubsub'

type EngineResponseWithId<T> = { requestId: string, projectId?: string, response: T }

const listeners = new Map<string, (flowResponse: EngineResponseWithId<unknown>) => void>()
const SERVER_ID = apId()

export const engineResponseWatcher = (log: FastifyBaseLogger) => ({
    getServerId(): string {
        return SERVER_ID
    },

    async init(): Promise<void> {
        log.info('[engineResponseWatcher#init] Initializing engine run watcher')
        await pubsub.subscribe(
            `engine-run:sync:${SERVER_ID}`,
            (message: string) => {
                const parsedMessage: EngineResponseWithId<unknown> = JSON.parse(message)
                const listener = listeners.get(parsedMessage.requestId)
                
                if (listener) {
                    listener(parsedMessage)
                }
                
                log.info(
                    { requestId: parsedMessage.requestId }, 
                    '[engineWatcher#init]',
                )
            },
        )
    },

    async oneTimeListener<T>(requestId: string, timeoutRequest: boolean, timeoutMs: number | undefined, defaultResponse: T | undefined, projectId?: string): Promise<T> {
        log.info('[engineWatcher#listen]')

        return new Promise<T>((resolve) => {
            let timeout: NodeJS.Timeout

            if (timeoutRequest) {
                timeout = setTimeout(() => {
                    log.info('[engineWatcher#listen] Timeout reached')
                    listeners.delete(requestId)
                    resolve(defaultResponse as T)
                }, timeoutMs)
            }

            const responseHandler = (flowResponse: EngineResponseWithId<unknown>) => {
                if (!isNil(projectId) && !isNil(flowResponse.projectId) && flowResponse.projectId !== projectId) {
                    log.warn({ requestId, project: { id: flowResponse.projectId } }, '[engineWatcher#listen] Ignored a response published for another project')
                    return
                }
                if (timeout) {
                    clearTimeout(timeout)
                }
                listeners.delete(requestId)
                log.info({ requestId }, '[engineWatcher#listen] Response received')
                resolve(flowResponse.response as T)
            }

            listeners.set(requestId, responseHandler)
        })
    },

    async publish(webserverId: string, requestId: string, response: unknown): Promise<void> {
        await pubsub.publish(
            `engine-run:sync:${webserverId}`,
            JSON.stringify({ requestId, response }),
        )
    },

    async shutdown(): Promise<void> {
        await pubsub.unsubscribe(`engine-run:sync:${SERVER_ID}`)
    },
})
