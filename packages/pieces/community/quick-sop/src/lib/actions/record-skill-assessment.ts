import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { quickSopClient } from '../common/client';
import { quickSopProps } from '../common/props';

export const recordSkillAssessmentAction = createAction({
  auth: quickSopAuth,
  name: 'record_skill_assessment',
  displayName: 'Record Skill Assessment',
  description: 'Signs someone off on a job after watching them do it (needs a read and write key).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Record a skills matrix assessment: set a person to trained, competent or can train others for an SOP, or remove their level (a note is then required).',
    idempotent: true,
  },
  props: {
    sopId: quickSopProps.sopDropdown({ required: true, displayName: 'SOP' }),
    personId: quickSopProps.personDropdown({ required: true, displayName: 'Person' }),
    level: Property.StaticDropdown({
      displayName: 'Level',
      required: true,
      options: {
        options: [
          { label: 'Trained', value: 'trained' },
          { label: 'Competent', value: 'competent' },
          { label: 'Can train others', value: 'can_train' },
          { label: 'Remove level', value: 'removed' },
        ],
      },
    }),
    expiresMonths: Property.StaticDropdown<number>({
      displayName: 'Refresh After',
      description: 'Leave empty to use the workspace setting.',
      required: false,
      options: {
        options: [
          { label: "Doesn't expire", value: 0 },
          { label: '3 months', value: 3 },
          { label: '6 months', value: 6 },
          { label: '12 months', value: 12 },
          { label: '24 months', value: 24 },
          { label: '36 months', value: 36 },
        ],
      },
    }),
    note: Property.LongText({ displayName: 'Note', description: 'Needed when removing a level.', required: false }),
  },
  async run({ auth, propsValue }) {
    if (propsValue.level === 'removed' && !propsValue.note) {
      throw new Error('Add a note saying why the level is being removed.');
    }
    return quickSopClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/skills',
      body: {
        sopId: propsValue.sopId,
        personId: propsValue.personId,
        level: propsValue.level,
        expiresMonths: propsValue.expiresMonths,
        note: propsValue.note,
      },
    });
  },
});
