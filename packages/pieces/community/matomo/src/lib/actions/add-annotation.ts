import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { addAnnotation } from '../api';
import { matomoAuth } from '../auth';

export const addAnnotationAction = createAction({
  name: 'add_annotation',
  classification: 'WRITE',
  auth: matomoAuth,
  displayName: 'Add Annotation',
  description: "Adds a dated note to your Matomo site's graphs.",
  audience: 'both',
  aiMetadata: { description: 'Creates a dated annotation (a note marking an event) on the configured Matomo site, optionally starred. Use to flag a date in analytics reports, e.g. tagging a deployment or campaign launch. Requires the note text and a date in YYYY-MM-DD format. Not idempotent: each call adds a new annotation, even with identical input.', idempotent: false },
  props: {
    site_info: Property.MarkDown({
      value: 'The note goes to the site set in your Matomo connection.',
      variant: MarkdownVariant.INFO,
    }),
    note: Property.ShortText({
      displayName: 'Note',
      description: "Shown on Matomo's graphs on the date below.",
      placeholder: 'Launched the spring campaign',
      required: true,
    }),
    starred: Property.Checkbox({
      displayName: 'Starred',
      description: 'Star the note to highlight it in Matomo.',
      defaultValue: false,
      required: false,
    }),
    date: Property.DateTime({
      displayName: 'Date',
      description: 'The day the note marks, in UTC. Any time is dropped.',
      placeholder: '2026-05-01',
      required: true,
    }),
  },
  propertyGroups: [
    { key: 'annotation', display: 'section', label: 'Annotation', icon: 'text', props: ['site_info', 'note', 'starred'] },
    { key: 'when', display: 'section', label: 'When', icon: 'calendar', props: ['date'] },
  ],
  async run(context) {
    return await addAnnotation(context.auth.props, {
      note: context.propsValue.note,
      date: context.propsValue.date.slice(0, 10),
      starred: context.propsValue.starred ? '1' : '0',
    });
  },
});
