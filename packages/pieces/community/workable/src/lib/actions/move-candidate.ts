import { createAction } from '@activepieces/pieces-framework';
import { workableAuth } from '../auth';
import { workableOps } from '../common/operations';
import { accountSubdomainProp, candidateIdProp, jobDropdown, memberDropdown, stageDropdown } from '../common/props';
import { workableSchemas } from '../common/schemas';

export const moveCandidate = createAction({
  auth: workableAuth,
  name: 'moveCandidate',
  classification: 'WRITE',
  displayName: 'Move Candidate',
  description: 'Moves a candidate to another stage of their job pipeline.',
  audience: 'human',
  aiMetadata: {
    description:
      'Move a Workable candidate to a pipeline stage picked from dropdowns, recorded as the chosen hiring-team member. Running it again with the same stage leaves the candidate in that stage.',
    idempotent: false,
  },
  outputSchema: workableSchemas.moved,
  propertyGroups: [
    { key: 'candidate', display: 'section', label: 'Candidate', icon: 'user', props: ['id'] },
    { key: 'destination', display: 'section', label: 'Move to', icon: 'send', props: ['job', 'target_stage', 'member_id'] },
  ],
  props: {
    id: candidateIdProp,
    job: jobDropdown({ displayName: 'Job', description: "The candidate's job. Only used to list its stages.", required: false }),
    target_stage: stageDropdown({ required: true, description: 'Stage to move the candidate to.' }),
    member_id: memberDropdown({ description: 'The hiring-team member the move is recorded for.' }),
    account_subdomain: accountSubdomainProp,
  },
  async run(context) {
    const p = context.propsValue;
    const client = workableOps.client({ auth: context.auth, subdomain: p.account_subdomain });
    return workableOps.moveCandidate({ client, candidateId: p.id, memberId: p.member_id, targetStage: p.target_stage });
  },
});
