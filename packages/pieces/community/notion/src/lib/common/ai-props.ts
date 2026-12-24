import { Property } from '@activepieces/pieces-framework';
import type { PropParams } from './props';

function pageSize<R extends boolean>({
  required,
  displayName = 'Page Size',
  description = 'Maximum number of rows to return (1–100). Defaults to 100.',
}: PropParams<R>) {
  return Property.Number({ displayName, description, required });
}

export const notionAiProps = { pageSize };
