import '../src/index'
import { pollingTrigger } from './support/context'
import { newContact as definition } from '../src/lib/trigger/new-contact'
import { hookContext } from './support/fake-salesforce'
import { describeRecordTriggerBehaviour } from './support/record-trigger-scenarios'

const trigger = pollingTrigger(definition)

const propsValue = {}

describeRecordTriggerBehaviour({
    name: 'New Contact',
    tableName: 'Contact',
    isNewTrigger: true,
    hooks: {
        onEnable: ({ store, isRepublish }) => trigger.onEnable(hookContext<Props>({ store, propsValue, isRepublish })),
        run: ({ store }) => trigger.run(hookContext<Props>({ store, propsValue })),
        test: ({ store }) => trigger.test(hookContext<Props>({ store, propsValue })),
    },
})

type Props = typeof definition.props
