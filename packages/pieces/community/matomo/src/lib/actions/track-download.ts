import { createAction, Property } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';
import { matomoProps } from '../props';

export const trackDownloadAction = createAction({
  name: 'track_download',
  classification: 'WRITE',
  auth: matomoAuth,
  displayName: 'Track Download',
  description: 'Record a file download in Matomo from your server',
  audience: 'both',
  aiMetadata: {
    description:
      'Records a file download on a Matomo site through the Tracking API, so it shows in the Downloads report. Use for files handed out by a server or script, where the Matomo JavaScript does not see the click. Requires the full URL of the file. Matomo does not confirm that it stored the download. Not idempotent: each call records another download.',
    idempotent: false,
  },
  props: {
    file_url: Property.ShortText({
      displayName: 'File URL',
      description: 'The full address of the file, such as https://example.com/downloads/app-3.7.0.zip.',
      required: true,
    }),
    site_id: matomoProps.site({ description: 'The site to record the download on.' }),
    ...matomoProps.visit,
  },
  async run(context) {
    const auth = context.auth.props;
    const fileUrl = context.propsValue.file_url.trim();
    const tracked = await matomoApi.track({
      auth,
      siteId: matomoProps.siteOf({ auth, picked: context.propsValue.site_id }),
      params: { download: fileUrl, url: fileUrl },
      visit: context.propsValue,
    });
    return { ...tracked, file_url: fileUrl };
  },
});
