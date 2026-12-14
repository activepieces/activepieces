import { Property } from '@activepieces/pieces-framework';
import { fathomAuth } from '../auth';
import { fathomClient, FathomSite } from './client';

function siteDropdown({ displayName, description }: { displayName: string; description: string }) {
  return Property.Dropdown({
    auth: fathomAuth,
    displayName,
    description,
    refreshers: [],
    required: true,
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Connect your Fathom account first.' };
      }
      try {
        const sites = await fathomClient.listAll<FathomSite>({
          token: auth.secret_text,
          path: ['sites'],
          operation: 'list sites',
          cursorOf: (site) => site.id,
        });
        return {
          disabled: false,
          options: sites.map((site) => ({ label: `${site.name} (${site.id})`, value: site.id })),
        };
      } catch (error) {
        return {
          disabled: true,
          options: [],
          placeholder: error instanceof Error ? error.message : 'Could not load sites.',
        };
      }
    },
  });
}

export const fathomProps = {
  site: ({ description }: { description?: string } = {}) =>
    siteDropdown({
      displayName: 'Site ID',
      description: description ?? 'The Fathom site. Pick one, or map a site ID (e.g. CDBUGS) from an earlier step.',
    }),
};
