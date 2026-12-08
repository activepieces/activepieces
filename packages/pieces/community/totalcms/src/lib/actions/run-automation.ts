import { createAction, Property } from '@activepieces/pieces-framework';
import { cmsAuth } from '../auth';
import { totalcmsOperations } from '../common/operations';
import { totalcmsProps } from '../common/props';
import { totalcmsOutputSchemas } from '../output-schemas';

export const runAutomationAction = createAction({
  name: 'run_automation',
  classification: 'WRITE',
  auth: cmsAuth,
  displayName: 'Run Automation',
  description: 'Runs a Total CMS automation through its Webhook trigger.',
  audience: 'human',
  aiMetadata: {
    description:
      'Runs a Total CMS automation by calling its Webhook trigger, optionally passing a JSON object of inputs. Returns the result when the trigger is Synchronous, otherwise queued with a run ID. The automation must be turned on and have a Webhook trigger. Each call runs it again.',
    idempotent: false,
  },
  props: {
    setup: Property.MarkDown({
      value: `**Before you use this step, in Total CMS:**

1. Open the automation and add a **Webhook** trigger with **API Key** authentication.
2. Turn on **Synchronous** on that trigger if this step should wait for the automation and return its result.
3. Under **Utilities → API Keys**, check that your API key allows **POST** and **All Automations**.`,
    }),
    automation: totalcmsProps.automation(),
    payload: totalcmsOperations.automationPayloadProp(),
  },
  outputSchema: totalcmsOutputSchemas.automationRun,
  async run(context) {
    return totalcmsOperations.runAutomation({
      auth: context.auth,
      automation: context.propsValue.automation,
      payload: context.propsValue.payload,
    });
  },
});
