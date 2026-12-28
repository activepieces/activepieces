import '../src/index'
import { pollingTrigger } from './support/context'
import { newOrUpdatedRecord as definition } from '../src/lib/trigger/new-updated-record'
import { hookContext } from './support/fake-salesforce'
import { describeRecordTriggerBehaviour } from './support/record-trigger-scenarios'

const trigger = pollingTrigger(definition)

const propsValue = { object: 'Account', conditions: undefined }

describeRecordTriggerBehaviour({
    name: 'New or Updated Record',
    tableName: 'Account',
    isNewTrigger: false,
    hooks: {
        onEnable: ({ store, isRepublish }) => trigger.onEnable(hookContext<Props>({ store, propsValue, isRepublish })),
        run: ({ store }) => trigger.run(hookContext<Props>({ store, propsValue })),
        test: ({ store }) => trigger.test(hookContext<Props>({ store, propsValue })),
    },
})

type Props = typeof definition.props
