import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/index'
import { newUpdatedFile as definition } from '../src/lib/trigger/new-updated-file'
import { idsOf, pollingTrigger } from './support/context'
import { advance, fakeSalesforce, hookContext, memoryStore, resetFakeSalesforce, sfDate, table } from './support/fake-salesforce'
import { describeRecordTriggerBehaviour } from './support/record-trigger-scenarios'

const trigger = pollingTrigger(definition)

const propsValue = { scope_info: undefined }

describeRecordTriggerBehaviour({
    name: 'New or Updated File',
    tableName: 'ContentDocument',
    isNewTrigger: false,
    hooks: {
        onEnable: ({ store, isRepublish }) => trigger.onEnable(hookContext<Props>({ store, propsValue, isRepublish })),
        run: ({ store }) => trigger.run(hookContext<Props>({ store, propsValue })),
        test: ({ store }) => trigger.test(hookContext<Props>({ store, propsValue })),
    },
})

describe('New or Updated File system-only touches', () => {
    beforeEach(() => {
        resetFakeSalesforce()
    })
    afterEach(() => {
        vi.useRealTimers()
        vi.restoreAllMocks()
    })

    it('does not fire when only SystemModstamp moves and fires when LastModifiedDate moves', async () => {
        const stamp = sfDate({ ms: fakeSalesforce.clock })
        const row = { Id: '069000000000001AAA', Title: 'doc', CreatedDate: stamp, LastModifiedDate: stamp, SystemModstamp: stamp }
        table({ name: 'ContentDocument' }).push(row)
        const store = memoryStore()
        await trigger.onEnable(hookContext<Props>({ store, propsValue }))
        advance({ ms: 5_000 })
        row.SystemModstamp = sfDate({ ms: fakeSalesforce.clock })
        advance({ ms: 60_000 })
        expect(await trigger.run(hookContext<Props>({ store, propsValue }))).toEqual([])
        row.LastModifiedDate = sfDate({ ms: fakeSalesforce.clock })
        advance({ ms: 60_000 })
        expect(idsOf({ rows: await trigger.run(hookContext<Props>({ store, propsValue })) })).toEqual(['069000000000001AAA'])
    })
})

type Props = typeof definition.props
