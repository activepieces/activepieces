import { wedofAuth } from '../../auth';
import { createAction, DynamicPropsValue, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofCommon } from '../../common/wedof';

export const createCertificationPartnerAudit = createAction({
  auth: wedofAuth,
  name: 'createCertificationPartnerAudit',
  classification: 'WRITE',
  displayName: "Créer un audit sur un partenariat",
  description: "Crée un audit sur le partenariat d'un organisme avec une certification.",
  audience: 'both',
  aiMetadata: {
    description:
      "Create an audit on a single certification partnership in Wedof, using an audit template chosen from those available for the certification. Pick this to audit one specific partner identified by SIRET; use create-general-audit to audit all active partners of a certification at once. Each call creates a new audit, so it is not idempotent. Requires the certification's certifInfo, the partner's SIRET, and a template id.",
    idempotent: false,
  },
  propertyGroups: [
    { key: 'audit', display: 'section', label: 'Audit', icon: 'file', props: ['certifInfo', 'siret', 'templateId'] },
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
    templateId: Property.DynamicProperties({
      auth: wedofAuth,
      displayName: "Modèle d'audit",
      refreshers: ['certifInfo'],
      required: true,
      props: async ({ auth, certifInfo }) => {
        if (!auth) return {};
        if (!certifInfo) {
          console.error('certifInfo is undefined');
          return {};
        }
        try {
          const response = await httpClient.sendRequest({
            method: HttpMethod.GET,
            url: `${wedofCommon.baseUrl}/certificationPartnerAuditTemplates`,
            queryParams: { certifInfo: certifInfo as unknown as string },
            headers: {
              'Content-Type': 'application/json',
              'X-Api-Key': auth.secret_text,
            },
          });
    
          const options = response.body.map((template: { id: string; name: string }) => ({
            label: template.name,
            value: template.id,
          }));
    
          return {
            templateId: Property.StaticDropdown({
              displayName: "Modèle d'audit",
              required: true,
              options: {
                options: options,
              },
            }),
          } as DynamicPropsValue;
    
        } catch (error) {
          console.error('Error fetching templates:', error);
          return {};
        }
      },
    }),
  },
  async run(context) {
     const message = {
      templateId: context.propsValue.templateId['templateId'] ?? null,
      };
      return (
        await httpClient.sendRequest({
          method: HttpMethod.POST,
          url:
            wedofCommon.baseUrl +
            '/certifications/' +
            context.propsValue.certifInfo +
            '/partners/'+ context.propsValue.siret + '/audits',
          body: message,
          headers: {
            'Content-Type': 'application/json',
            'X-Api-Key': context.auth.secret_text,
          },
        })
      ).body;
  },
});