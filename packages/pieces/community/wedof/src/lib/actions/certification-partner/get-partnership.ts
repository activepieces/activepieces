import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const getPartnership = createAction({
  auth: wedofAuth,
  name: 'getPartnership',
  classification: 'READ',
  displayName: "Récupérer un partenariat",
  description:
    "Récupère un partenariat à partir de la certification et du SIRET du partenaire.",
  audience: 'both',
  aiMetadata: {
    description:
      'Look up a single certification partnership by the certification certifInfo and the partner SIRET number. Read-only and safe to retry; pick this when you already know both identifiers and need the current partnership record. To remove a partnership use the delete action instead.',
    idempotent: true,
  },
  propertyGroups: [
    { key: 'partnership', display: 'section', label: 'Partenariat', icon: 'users', props: ['certifInfo', 'siret'] },
  ],
  props: {
    certifInfo: Property.ShortText({
      displayName: 'N° certifInfo',
      description: 'Identifiant certifInfo de la certification.',
      required: true,
      width: 'half',
    }),
    siret: Property.ShortText({
      displayName: 'SIRET du partenaire',
      description: "SIRET à 14 chiffres de l'organisme partenaire.",
      placeholder: '12345678900012',
      required: true,
      width: 'half',
    }),
  },
  async run(context) {
    return (
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url:
          wedofCommon.baseUrl +
          '/certifications/' +
          context.propsValue.certifInfo + 
          '/partners/' + 
          context.propsValue.siret,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
