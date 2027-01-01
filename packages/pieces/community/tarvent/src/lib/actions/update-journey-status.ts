import { createAction, Property } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventOperations } from '../common/operations';
import { tarventOutputSchemas } from '../output-schemas';

export const updateJourneyStatus = createAction({
  auth: tarventAuth,
  name: 'tarvent_update_journey_status',
  classification: 'WRITE',
  displayName: 'Start or Stop Journey',
  description: 'Starts or stops a journey.',
  audience: 'human',
  aiMetadata: {
    description:
      'Starts or stops a whole Tarvent automation journey by journey ID (not one contact; use Add/Remove A Contact From A Journey for that). Starting a journey can begin sending its emails to every contact it targets. Stopping blocks new contacts and lets the ones already in the journey carry on. Returns the journey ID and action. Not marked idempotent: Tarvent may reject starting a journey that is already running.',
    idempotent: false,
  },
  outputSchema: tarventOutputSchemas.journeyStatus,
  propertyGroups: [
    { key: 'change', display: 'section', label: 'Change', icon: 'sliders', props: ['journeyId', 'action'] },
  ],
  props: {
    journeyId: tarventCommon.journeyId(true, 'Journey to start or stop.'),
    action: Property.StaticDropdown({
      displayName: 'Action',
      description: 'Stop blocks new contacts. Contacts already in the journey carry on.',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Start', value: 'Start', description: 'Runs it', icon: 'send' },
          { label: 'Stop', value: 'Stop', description: 'Stops it', icon: 'blank' },
        ],
      },
    }),
  },
  async run(context) {
    return tarventOperations.setJourneyStatus({ auth: context.auth.props, journeyId: context.propsValue.journeyId, start: tarventCommon.isChoice({ value: context.propsValue.action, yes: 'Start', no: 'Stop' }) });
  },
});
