import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { gravitecAuth } from '../auth';
import { gravitecApi } from '../common/client';

export const getNotificationStatisticsAction = createAction({
  auth: gravitecAuth,
  name: 'get_notification_statistics',
  displayName: 'Get Notification Statistics',
  description: 'See how many subscribers a sent push reached and how many clicked or closed it',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads the delivery numbers of one push by its notification ID: status, sent, received, clicked and closed. Use it after Send Push Notification; numbers keep changing for a while after sending. Safe to retry.',
    idempotent: true,
  },
  props: {
    notificationId: Property.ShortText({
      displayName: 'Notification ID',
      description: 'The Notification ID from the output of a Send Push Notification step.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const notificationId = gravitecApi.required({ value: propsValue.notificationId, field: 'Notification ID' });
    if (!/^\d+$/.test(notificationId)) {
      throw new Error('Notification ID must be digits only, such as 987654321. Use the Notification ID from the output of a Send Push Notification step.');
    }
    const response = await gravitecApi.call({
      auth,
      method: HttpMethod.GET,
      path: `/messages/${notificationId}`,
    });
    const { send, ...stats } = gravitecApi.scalars(response);
    return {
      ...stats,
      notification_id: notificationId,
      status: stats['status'] ?? null,
      sent: send ?? stats['sent'] ?? null,
      received: stats['received'] ?? null,
      clicked: stats['clicked'] ?? null,
      closed: stats['closed'] ?? null,
    };
  },
});
