import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { redisHelper } from '../../../../../src/app/database/redis'
import { system } from '../../../../../src/app/helper/system/system'

describe('redisHelper.logErrors', () => {
    afterEach(() => vi.restoreAllMocks())

    it('sends an error event to the logger as one record, keeping its code', () => {
        const logError = vi.spyOn(system.globalLogger(), 'error').mockImplementation(() => undefined)
        const emitter = new EventEmitter()
        redisHelper.logErrors({ emitter, source: 'test-queue' })

        emitter.emit('error', Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }))

        expect(logError).toHaveBeenCalledTimes(1)
        expect(logError).toHaveBeenCalledWith(
            { error: expect.objectContaining({ message: 'read ECONNRESET' }), errorCode: 'ECONNRESET' },
            '[redis#test-queue] connection error',
        )
    })

    it('control: an error event with no listener is not handled', () => {
        const emitter = new EventEmitter()

        expect(() => emitter.emit('error', new Error('read ECONNRESET'))).toThrow('read ECONNRESET')
    })
})
