import { createAction, Property } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';

export const addAnnotationAction = createAction({
  name: 'add_annotation',
  classification: 'WRITE',
  auth: matomoAuth,
  displayName: 'Add Annotation',
  description: 'Add an annotation to a Matomo site',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a dated annotation (a note marking an event) on a Matomo site, optionally starred. Use to flag a date in analytics reports, e.g. tagging a deployment or campaign launch. Requires the note text. The date is YYYY-MM-DD and defaults to today in the timezone of the site; the site defaults to the one of the connection. Not idempotent: each call adds a new annotation, even with identical input.',
    idempotent: false,
  },
  props: {
    note: Property.ShortText({
      displayName: 'Note',
      description: 'The note to add',
      required: true,
    }),
    date: Property.ShortText({
      displayName: 'Date',
      description:
        'The day to add the note to, as YYYY-MM-DD. Leave empty for today. A date with a time and a timezone is placed on the day it falls on in the timezone of the site.',
      required: false,
    }),
    starred: Property.Checkbox({
      displayName: 'Starred',
      description: 'Whether or not the note should be starred',
      required: false,
      defaultValue: false,
    }),
    site_id: Property.Dropdown({
      auth: matomoAuth,
      displayName: 'Site',
      description: 'The site to add the note to. Leave empty to use the site of the connection.',
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return { disabled: true, placeholder: 'Connect your Matomo account first.', options: [] };
        }
        try {
          const sites = await matomoApi.listSites({ auth: auth.props });
          return {
            disabled: false,
            options: sites.map((site) => ({ label: `${site.name} (${site.id})`, value: site.id })),
          };
        } catch {
          return { disabled: true, placeholder: 'Could not load the sites. Check the connection.', options: [] };
        }
      },
    }),
  },
  async run(context) {
    const auth = context.auth.props;
    const siteId = context.propsValue.site_id || auth.siteId;
    const date = await matomoApi.annotationDate({ auth, siteId, value: context.propsValue.date });
    const data = await matomoApi.addAnnotation({
      auth,
      siteId,
      note: context.propsValue.note,
      date,
      starred: context.propsValue.starred === true,
    });
    return {
      success: true,
      data,
    };
  },
});
