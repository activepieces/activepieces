import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const resetPartnership = createAction({
  auth: wedofAuth,
  name: 'resetPartnership',
  classification: 'WRITE',
  displayName: "Réinitialiser un partenariat",
  description: "Réinitialise les données d'un partenariat à l'état « Demande en traitement ».",
  audience: 'both',
  aiMetadata: {
    description:
      "Reset an existing certification partnership (identified by certification certifInfo and partner SIRET) back to the 'request being processed' state. This mutates the partnership's status, so do not use it merely to read the record (use the get action) or to remove it (use the delete action).",
    idempotent: false,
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
        method: HttpMethod.POST,
        url: wedofCommon.baseUrl + '/certifications/'+ context.propsValue.certifInfo +'/partners/'+ context.propsValue.siret +'/reinitialize',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
      })
    ).body;
  },
});
