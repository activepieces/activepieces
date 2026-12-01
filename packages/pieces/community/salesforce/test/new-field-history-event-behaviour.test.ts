import '../src/index'
import { pollingTrigger } from './support/context'
import { newFieldHistoryEvent as definition } from '../src/lib/trigger/new-field-history-event'
import { hookContext } from './support/fake-salesforce'
import { describeRecordTriggerBehaviour } from './support/record-trigger-scenarios'

const trigger = pollingTrigger(definition)

const propsValue = { object: 'Account' }

describeRecordTriggerBehaviour({
    name: 'New Field History Event',
    tableName: 'AccountHistory',
    isNewTrigger: true,
    extraFields: { AccountId: '001000000000001AAA', Field: 'Industry', OldValue: 'A', NewValue: 'B' },
    hooks: {
        onEnable: ({ store, isRepublish }) => trigger.onEnable(hookContext<Props>({ store, propsValue, isRepublish })),
        run: ({ store }) => trigger.run(hookContext<Props>({ store, propsValue })),
        test: ({ store }) => trigger.test(hookContext<Props>({ store, propsValue })),
    },
})

type Props = typeof definition.props
