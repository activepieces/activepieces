import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { senderAuth } from '../auth';
import { senderApi } from '../common/api';
import { senderProps } from '../common/props';
import { senderSubscriberWriteOutputSchema } from '../output-schemas';

export const unsubscribeSubscriberAction = createAction({
  auth: senderAuth,
  name: 'unsubscribe_subscriber',
  outputSchema: senderSubscriberWriteOutputSchema,
  classification: 'DESTRUCTIVE',
  displayName: 'Unsubscribe Subscriber',
  description: 'Marks a subscriber as unsubscribed without deleting them',
  audience: 'human',
  aiMetadata: { description: 'Marks a subscriber as unsubscribed in a Sender account so they stop receiving campaigns. Use to honor an opt-out or suppress a contact. Identify the subscriber by their Sender subscriber ID. Idempotent: re-running on an already-unsubscribed contact leaves them unsubscribed with no further effect.', idempotent: true },
  props: {
    subscriber: senderProps.subscriber({ required: true }),
    info: Property.MarkDown({
      value: 'The subscriber is kept. SMS and transactional email statuses do not change.',
      variant: MarkdownVariant.INFO,
    }),
  },
  async run(context) {
    const { subscriber } = context.propsValue;
    const current = await senderApi.getSubscriber({ auth: context.auth, subscriberId: subscriber });
    return await senderApi.updateSubscriber({
      auth: context.auth,
      subscriberId: subscriber,
      subscriberStatus: 'UNSUBSCRIBED',
      firstname: current.firstname ?? undefined,
      lastname: current.lastname ?? undefined,
    });
  },
});
