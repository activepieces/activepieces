import { createAction, Property } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';
import { matomoProps, matomoUtils } from '../common/props';

export const addAnnotationAction = createAction({
  name: 'add_annotation',
  classification: 'WRITE',
  auth: matomoAuth,
  displayName: 'Add Annotation',
  description: 'Add an annotation to a Matomo site',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a dated annotation (a note marking an event) on a Matomo site so it shows on the analytics graphs, e.g. a deployment, campaign launch or outage. Requires the note text and the date as YYYY-MM-DD (a full ISO date-time also works; only its date part is used). siteId is optional; use List Sites to find it, otherwise the connection site is used. starred defaults to false. Returns the created annotation with its idNote, which Delete Annotation needs. Not idempotent: each call adds a new annotation, even with identical input.',
    idempotent: false,
  },
  props: {
    note: Property.ShortText({
      displayName: 'Note',
      description: 'Text shown on the Matomo evolution graph.',
      placeholder: 'Launched new pricing page',
      required: true,
    }),
    date: Property.ShortText({
      displayName: 'Date',
      description: 'The day to add the note to, as YYYY-MM-DD, in the site\'s time zone. A full date-time such as 2026-01-31T10:00:00+03:00 also works: its own date part is used, as written.',
      placeholder: '2026-01-31',
      required: true,
    }),
    starred: Property.Checkbox({
      displayName: 'Starred',
      description: 'Pin the note as important.',
      required: false,
      defaultValue: false,
    }),
    siteId: matomoProps.siteIdDropdown(),
  },
  outputSchema: {
    fields: [
      ...(matomoUtils.annotationOutputSchema.fields ?? []),
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'data', label: 'Raw Response', description: 'The annotation as Matomo returned it, kept for steps built on earlier versions.' },
    ],
  },
  async run(context) {
    const { note, date, starred, siteId } = context.propsValue;
    const created = await matomoApi.call({
      auth: context.auth.props,
      method: 'Annotations.add',
      idSite: siteId,
      params: {
        note,
        date: matomoUtils.toAnnotationDate(date),
        starred: starred ? 1 : 0,
      },
    });
    return { ...matomoUtils.toAnnotation(created), success: true, data: created };
  },
});
