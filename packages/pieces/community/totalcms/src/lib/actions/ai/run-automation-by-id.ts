import { createAction } from '@activepieces/pieces-framework';
import { cmsAuth } from '../../auth';
import { totalcmsOperations } from '../../common/operations';
import { totalcmsProps } from '../../common/props';
import { totalcmsOutputSchemas } from '../../output-schemas';

export const runAutomationByIdAction = createAction({
  name: 'run_automation_by_id',
  classification: 'WRITE',
  auth: cmsAuth,
  displayName: 'Run Automation (by ID)',
  description: 'Runs a Total CMS automation through its Webhook trigger.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Runs a Total CMS automation by its ID through its Webhook trigger, optionally passing a JSON object of inputs. Returns the result when the trigger is Synchronous, otherwise status queued with a run ID. Fails when the automation is off or has no Webhook trigger. List automations with Find Objects (by Collection ID) on the automations collection. Each call runs it again.',
    idempotent: false,
  },
  props: {
    automation: totalcmsProps.automationIdText(),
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
