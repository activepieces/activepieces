import { wedofAuth } from '../../auth';
import { createAction, DynamicPropsValue, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofCommon } from '../../common/wedof';

export const createGeneralAudit = createAction({
  auth: wedofAuth,
  name: 'createGeneralAudit',
  classification: 'DESTRUCTIVE',
  displayName: "Générer un audit général des partenaires",
  description: "Génère un audit pour chaque partenariat actif d'une certification.",
  audience: 'both',
  aiMetadata: {
    description:
      "Generate (and optionally auto-close) an audit for every active partnership of a Wedof certification in one bulk operation, with options to update each partner's compliance and auto-suspend non-compliant partners. Pick this for a certification-wide sweep; use create-certification-partner-audit to audit a single partner by SIRET. Each call creates new audits, so it is not idempotent. Requires the certification's certifInfo and an audit template id.",
    idempotent: false,
  },
  propertyGroups: [
    { key: 'audit', display: 'section', label: 'Audit', icon: 'file', props: ['certifInfo', 'templateId'] },
    { key: 'options', display: 'section', label: 'Options', icon: 'sliders', props: ['complete', 'updateCompliance', 'suspend'] },
  ],
  props: {
    certifInfo: Property.ShortText({
      displayName: 'N° certifInfo',
      description: 'Identifiant certifInfo de la certification.',
      required: true,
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
    complete: Property.StaticDropdown({
        displayName: "Clôturer les audits",
        required: false,
        width: 'half',
        defaultValue : true,
        options: {
            disabled: false,
            options: [
              {
                label: "Non",
                value: false,
              },
              {
                label: 'Oui',
                value: true,
              },
            ],
          },
    }),
    updateCompliance: Property.StaticDropdown({
        displayName: "Mettre à jour la conformité",
        required: false,
        width: 'half',
        defaultValue : true,
        options: {
            disabled: false,
            options: [
              {
                label: "Non",
                value: false,
              },
              {
                label: 'Oui',
                value: true,
              },
            ],
          },
    }),
    suspend: Property.StaticDropdown({
        displayName: "Suspendre si non conforme",
        description: "Uniquement pour une certification active.",
        required: false,
        defaultValue : true,
        options: {
            disabled: false,
            options: [
              {
                label: "Non",
                value: false,
              },
              {
                label: 'Oui',
                value: true,
              },
            ],
          },
    }),

  },
  async run(context) {
     const message = {
      templateId: context.propsValue.templateId['templateId'] ?? null,
      complete: context.propsValue.complete,
      updateCompliance: context.propsValue.updateCompliance,
      suspend: context.propsValue.suspend,
      };
      return (
        await httpClient.sendRequest({
          method: HttpMethod.POST,
          url:
            wedofCommon.baseUrl +
            '/certifications/' +
            context.propsValue.certifInfo + '/partners/audits',
          body: message,
          headers: {
            'Content-Type': 'application/json',
            'X-Api-Key': context.auth.secret_text,
          },
        })
      ).body;
  },
});