import { wedofAuth } from '../auth';
import { createAction, DynamicPropsValue, isNil, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { wedofCommon } from '../common/wedof';

export const sendFile = createAction({
  auth: wedofAuth,
  name: 'sendFile',
  classification: 'WRITE',
  displayName: "Envoyer un fichier",
  description: "Envoie un fichier sur un dossier de formation ou de certification.",
  audience: 'both',
  aiMetadata: {
    description:
      'Uploads a document to a single folder (a training or certification folder selected via the folder-type input), provided as a direct file, a file URL, or a link to download. Not idempotent: each call adds a new document to the folder. Use to attach a file to one specific folder by its number.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'folder', display: 'section', label: 'Dossier', icon: 'file', props: ['entityClass', 'externalId'] },
    { key: 'file', display: 'section', label: 'Fichier', icon: 'paperclip', props: ['title', 'typeId', 'typeFile', 'files'] },
  ],
  props: {
    entityClass: Property.StaticDropdown({
      displayName: 'Type de dossier',
      required: true,
      display: 'cards',
      options: {
        options: [
          { value: 'certificationFolders', label: 'Certification' },
          { value: 'registrationFolders', label: 'Formation' },
        ],
        disabled: false,
      },
    }),
    externalId: Property.ShortText({
      displayName: 'N° du dossier',
      description: 'Numéro externalId du dossier, souvent repris d\'une étape précédente.',
      required: true,
    }),
    title: Property.ShortText({
      displayName: 'Titre du fichier',
      required: false,
    }),
    typeId: Property.DynamicProperties({
      auth: wedofAuth,
      displayName: 'Type de fichier',
      refreshers: ['entityClass', 'externalId'],
      required: true,
      props: async ({ auth, entityClass, externalId }) => {
        const fields: DynamicPropsValue = {};
        if (!auth) return {};
        if (!entityClass) {
          console.error('entityClass is undefined');
          return {};
        }
        if (!externalId) {
          console.error('externalId is undefined');
          return {};
        }
        try {
          const res = await httpClient.sendRequest({
            method: HttpMethod.GET,
            url: `${wedofCommon.baseUrl}/${entityClass}/${externalId}/files`,
            headers: {
              'Content-Type': 'application/json',
              'X-Api-Key': auth.secret_text,
            },
          });
          const data = res.body;
          if (Array.isArray(data)) {
            const seen = new Set<string>();
            const options = data
              .filter((option: { typeId: string; name: string }) => {
                if (seen.has(option.typeId)) {
                  return false;
                }
                seen.add(option.typeId);
                return true;
              })
              .map((option: { typeId: string; name: string }) => ({
                value: option.typeId,
                label: option.name,
              }));
            fields['typeId'] = Property.StaticDropdown({
              displayName: 'Type de fichier',
              options: {
                options,
                disabled: false,
              },
              required: false,
            });
          }
        } catch (error) {
          console.error('Error fetching data:', error);
        }
        return fields;
      },
    }),
    typeFile: Property.StaticDropdown({
      displayName: "Mode d'envoi",
      required: false,
      defaultValue: 'file',
      options: {
        options: [
          { value: 'file', label: 'Joindre un fichier' },
          { value: 'fileUrl', label: "Envoyer le lien" },
          { value: 'url', label: 'Télécharger depuis un lien' },
        ],
        disabled: false,
      },
    }),
    files: Property.DynamicProperties({
      auth: wedofAuth,
      displayName: 'Fichier',
      required: true,
      refreshers: ['typeFile'],
      props: async ({ typeFile }) => {
        const props: DynamicPropsValue = {};
        if (typeFile === 'url') {
          props['fileToDownload'] = Property.LongText({
            displayName: 'Lien vers le document',
            description: 'URL du fichier à télécharger.',
            required: true,
          });
        } else if (typeFile === 'fileUrl') {
          props['file'] = Property.LongText({
            displayName: 'Lien à envoyer',
            description: 'URL du fichier.',
            required: true,
          });
        } else if (typeFile === 'file') {
          props['file'] = Property.File({
            displayName: 'Fichier à envoyer',
            required: true,
          });
        }
        return props;
      },
    }),
  },
  async run(context) {
      const { title, typeId, files } = context.propsValue;
      const file = files['file'];
      const formData = new FormData();
      const selectedTypeId = typeId['typeId'] ?? typeId['undefined'];
      if (!isNil(selectedTypeId)) {
        formData.append('typeId', String(selectedTypeId));
      }
      if (!isNil(title)) {
        formData.append('title', title);
      }
      if (isUploadedFile(file)) {
        formData.append('file', new Blob([new Uint8Array(file.data)]), file.filename);
      } else if (!isNil(file)) {
        formData.append('file', String(file));
      }
      if (!isNil(files['fileToDownload'])) {
        formData.append('fileToDownload', String(files['fileToDownload']));
      }
      return (
        await httpClient.sendRequest({
          method: HttpMethod.POST,
          url:
            wedofCommon.baseUrl +
            '/' +
            context.propsValue.entityClass +
            '/'+ context.propsValue.externalId + '/files',
          body: formData,
          headers: {
            'X-Api-Key': context.auth.secret_text,
          },
        })
      ).body;
  },
});

function isUploadedFile(value: unknown): value is { filename: string; data: Buffer } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'filename' in value &&
    typeof value.filename === 'string' &&
    'data' in value &&
    Buffer.isBuffer(value.data)
  );
}
