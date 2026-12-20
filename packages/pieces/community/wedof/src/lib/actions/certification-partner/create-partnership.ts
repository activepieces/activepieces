import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofAuth } from '../../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { wedofCommon } from '../../common/wedof';

export const createPartnership = createAction({
  auth: wedofAuth,
  name: 'createPartnership',
  classification: 'WRITE',
  displayName: "Créer un partenariat",
  description: "Crée un partenariat entre une certification et un organisme partenaire.",
  audience: 'both',
  aiMetadata: {
    description:
      "Create a new partnership between a Wedof certification and a training organization identified by its SIRET. Pick this to request/establish a partner relationship; use update-partnership to modify an existing one. Requires the certification's certifInfo and the partner's SIRET, and is not idempotent.",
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
        url: wedofCommon.baseUrl + '/certifications/partners/' + context.propsValue.siret,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': context.auth.secret_text,
        },
        body:{
          'certifInfo': context.propsValue.certifInfo,
        }

      })
    ).body;
  },
});
