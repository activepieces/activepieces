import { createAction, Property } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';
import { matomoProps, matomoUtils } from '../common/props';

export const addAnnotationAction = createAction({
  name: 'add_annotation',
  classification: 'WRITE',
  auth: matomoAuth,
  displayName: 'Add Annotation',
  description: "Adds a dated note to your Matomo site's graphs.",
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a dated annotation (a note marking an event) on a Matomo site so it shows on the analytics graphs, e.g. a deployment, campaign launch or outage. Requires the note text and the date as YYYY-MM-DD (a full ISO date-time also works; only its date part is used). siteId is optional; use List Sites to find it, otherwise the connection site is used. starred defaults to false. Returns the created annotation with its idNote, which Delete Annotation needs. Not idempotent: each call adds a new annotation, even with identical input.',
    idempotent: false,
  },
  props: {
    note: Property.ShortText({
      displayName: 'Note',
      description: "Shown on Matomo's graphs on the date below.",
      placeholder: 'Launched the spring campaign',
      required: true,
    }),
    starred: Property.Checkbox({
      displayName: 'Starred',
      description: 'Star the note to highlight it in Matomo.',
      required: false,
      defaultValue: false,
    }),
    siteId: matomoProps.siteIdDropdown(),
    date: Property.ShortText({
      displayName: 'Date',
      description: 'The day the note marks, as YYYY-MM-DD in the site time zone.',
      placeholder: '2026-05-01',
      required: true,
    }),
  },
  propertyGroups: [
    { key: 'annotation', display: 'section', label: 'Annotation', icon: 'text', props: ['note', 'starred', 'siteId'] },
    { key: 'when', display: 'section', label: 'When', icon: 'calendar', props: ['date'] },
  ],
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
