import { Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';

const httpMethodDropdownOptions = Object.values(HttpMethod).map((m) => ({
  label: m,
  value: m,
}));

export const httpMethodDropdown = Property.StaticDropdown<HttpMethod>({
  displayName: 'Method',
  description: 'GET reads data, POST creates it.',
  required: true,
  defaultValue: HttpMethod.GET,
  options: { options: httpMethodDropdownOptions },
});

export const rawContentTypeDropdown = Property.StaticDropdown<string>({
  displayName: 'Content Type',
  description: 'A Content-Type header set above is used instead.',
  required: false,
  defaultValue: 'application/json',
  options: {
    options: [
      { label: 'JSON', value: 'application/json' },
      { label: 'XML (application/xml)', value: 'application/xml' },
      { label: 'XML (text/xml)', value: 'text/xml' },
      { label: 'Plain text', value: 'text/plain' },
    ],
  },
});
