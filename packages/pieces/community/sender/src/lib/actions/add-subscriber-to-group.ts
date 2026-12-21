import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { senderAuth } from '../auth';
import { senderApi } from '../common/api';
import { senderProps } from '../common/props';
import { senderSubscriberWriteOutputSchema } from '../output-schemas';

export const addSubscriberToGroupAction = createAction({
  auth: senderAuth,
  name: 'add_subscriber_to_group',
  outputSchema: senderSubscriberWriteOutputSchema,
  classification: 'WRITE',
  displayName: 'Add Subscriber to Group',
  description: 'Adds a subscriber to groups and keeps their current groups',
  audience: 'human',
  aiMetadata: { description: 'Assigns a single subscriber to one or more groups/lists in a Sender account, identified by their subscriber ID. Use to segment a contact for targeted campaigns. Idempotent: adding a contact already in a group leaves membership unchanged.', idempotent: true },
  props: {
    subscriber: senderProps.subscriber({ required: true }),
    groups: senderProps.groupIds({ required: true, description: 'Groups to add the subscriber to.' }),
    info: Property.MarkDown({
      value: 'The subscriber stays in the groups they are already in.',
      variant: MarkdownVariant.INFO,
    }),
  },
  async run(context) {
    const { subscriber, groups } = context.propsValue;
    const current = await senderApi.getSubscriber({ auth: context.auth, subscriberId: subscriber });
    const existing = (current.subscriber_tags ?? []).map((group) => group.id);
    return await senderApi.updateSubscriber({
      auth: context.auth,
      subscriberId: subscriber,
      groups: [...new Set([...existing, ...groups])],
      firstname: current.firstname ?? undefined,
      lastname: current.lastname ?? undefined,
    });
  },
});
