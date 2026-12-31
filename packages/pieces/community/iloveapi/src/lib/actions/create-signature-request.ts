import { Property, createAction } from '@activepieces/pieces-framework';
import { iloveapiAuth } from '../common/auth';
import { iLoveApi } from '../common/client';
import { regionOf, regionProp, rowFiles } from '../common/props';
import { iloveSchemas } from '../common/schemas';
import { signatureBodyOf } from '../common/signature';

export const createSignatureRequestAction = createAction({
  auth: iloveapiAuth,
  name: 'create_signature_request',
  classification: 'WRITE',
  displayName: 'Create Signature Request',
  description:
    'Send one or more PDF documents for electronic signature, with custom signers and signature placeholders.',
  audience: 'human',
  outputSchema: iloveSchemas.signature,
  aiMetadata: {
    description:
      'Start an electronic signature request: upload one or more PDFs and define the signers (by name and email, each as signer, validator, or viewer) plus optional field placeholders matched to signers by email. Returns a requester token used by the status, reminder, void, expiration, and download actions. Each call creates a brand-new request and dispatches invitation emails, so it is not idempotent.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'documents',
      display: 'section',
      label: 'Documents',
      icon: 'file',
      props: ['files'],
    },
    {
      key: 'signers',
      display: 'section',
      label: 'Signers',
      icon: 'users',
      props: ['signers', 'lock_order'],
    },
    {
      key: 'signature',
      display: 'section',
      label: 'Signature',
      icon: 'type',
      props: ['elements', 'certified'],
    },
    {
      key: 'invitation',
      display: 'section',
      label: 'Invitation email',
      icon: 'send',
      props: ['brand_name', 'language', 'subject_signer', 'message_signer'],
    },
    {
      key: 'deadline',
      display: 'section',
      label: 'Deadline and reminders',
      icon: 'calendar',
      props: ['expiration_days', 'signer_reminders'],
    },
  ],
  props: {
    files: Property.Array({
      displayName: 'PDF Files',
      description: 'Up to 5 PDFs.',
      required: true,
      properties: {
        file: Property.File({
          displayName: 'File',
          required: true,
        }),
      },
    }),
    signers: Property.Array({
      displayName: 'Signers',
      description: 'Up to 50 people.',
      required: true,
      properties: {
        name: Property.ShortText({
          displayName: 'Name',
          placeholder: 'Jane Doe',
          required: true,
        }),
        email: Property.ShortText({
          displayName: 'Email',
          placeholder: 'jane@example.com',
          required: true,
        }),
        phone: Property.ShortText({
          displayName: 'Phone',
          description: 'With the country code. May use extra iLoveAPI credits.',
          placeholder: '+14155550100',
          required: false,
        }),
        type: Property.StaticDropdown({
          displayName: 'Role',
          description: 'Empty: Signer.',
          required: false,
          defaultValue: 'signer',
          options: {
            disabled: false,
            options: [
              { label: 'Signer (can sign)', value: 'signer' },
              { label: 'Validator (approves)', value: 'validator' },
              { label: 'Viewer (read only)', value: 'viewer' },
            ],
          },
        }),
        force_signature_type: Property.StaticDropdown({
          displayName: 'Signature Type',
          description: 'Empty: any type.',
          required: false,
          defaultValue: 'all',
          options: {
            disabled: false,
            options: [
              { label: 'Any type', value: 'all' },
              { label: 'Typed', value: 'text' },
              { label: 'Hand-drawn', value: 'sign' },
              { label: 'Uploaded image', value: 'image' },
            ],
          },
        }),
        access_code: Property.ShortText({
          displayName: 'Access Code',
          description: 'The signer enters it before opening the document.',
          required: false,
        }),
      },
    }),
    elements: Property.Array({
      displayName: 'Signature Elements',
      description: 'Where people sign. Empty: signers place their own fields.',
      required: false,
      properties: {
        signer_email: Property.ShortText({
          displayName: 'Signer Email',
          description: 'Must match one of the signers above.',
          placeholder: 'jane@example.com',
          required: true,
        }),
        type: Property.StaticDropdown({
          displayName: 'Element Type',
          required: true,
          defaultValue: 'signature',
          options: {
            disabled: false,
            options: [
              { label: 'Signature', value: 'signature' },
              { label: 'Initials', value: 'initials' },
              { label: 'Date', value: 'date' },
              { label: 'Static Text', value: 'text' },
              { label: 'Input Field', value: 'input' },
            ],
          },
        }),
        position: Property.ShortText({
          displayName: 'Position',
          description: 'Words such as right bottom, horizontal first, or X and Y from the top left with Y negative, such as 30 -100.',
          placeholder: 'right bottom',
          required: true,
          defaultValue: 'right bottom',
        }),
        pages: Property.ShortText({
          displayName: 'Pages',
          description: 'Pages and ranges such as 1,3-5. Use -1 for the last page.',
          placeholder: '1-3',
          required: true,
          defaultValue: '1',
        }),
        size: Property.Number({
          displayName: 'Size',
          description: 'Height of the element. Empty: 50 for a signature, 14 for the other types.',
          required: false,
        }),
        content: Property.ShortText({
          displayName: 'Content',
          description: 'For Static Text, the text to show. For Date, a format such as d-m-Y. Empty date: Y-m-d.',
          required: false,
        }),
        color: Property.ShortText({
          displayName: 'Color',
          description: 'Hex code, for text only.',
          placeholder: '#000000',
          required: false,
        }),
      },
    }),
    brand_name: Property.ShortText({
      displayName: 'Brand Name',
      description: 'Sender name in the email and on the signing page.',
      width: 'half',
      required: false,
    }),
    language: Property.StaticDropdown({
      displayName: 'Language',
      width: 'half',
      required: false,
      defaultValue: 'en-US',
      options: {
        disabled: false,
        options: [
          { label: 'English (US)', value: 'en-US' },
          { label: 'Spanish', value: 'es' },
          { label: 'French', value: 'fr' },
          { label: 'German', value: 'de' },
          { label: 'Italian', value: 'it' },
          { label: 'Portuguese', value: 'pt' },
          { label: 'Catalan', value: 'ca' },
          { label: 'Dutch', value: 'nl' },
        ],
      },
    }),
    subject_signer: Property.ShortText({
      displayName: 'Email Subject',
      description: 'Empty: the standard iLoveSign subject.',
      required: false,
    }),
    message_signer: Property.LongText({
      displayName: 'Email Message',
      description: 'Empty: the standard iLoveSign message.',
      required: false,
    }),
    expiration_days: Property.Number({
      displayName: 'Expiration',
      description: 'In days, 1 to 130. Empty: 120.',
      required: false,
    }),
    lock_order: Property.Checkbox({
      displayName: 'Sign in Order',
      description: 'Each signer gets the document after the one before signs.',
      required: false,
      defaultValue: false,
    }),
    signer_reminders: Property.Checkbox({
      displayName: 'Auto Reminders',
      description: 'Emails signers who have not signed yet.',
      reveals: ['signer_reminder_days_cycle'],
      required: false,
      defaultValue: true,
    }),
    signer_reminder_days_cycle: Property.Number({
      displayName: 'Reminder Frequency',
      description: 'Days between reminders, 1 to 130. Empty: 1.',
      required: false,
    }),
    region: regionProp,
    certified: Property.Checkbox({
      displayName: 'Certified Signature',
      description: 'Adds a certified seal to the final PDF.',
      required: false,
      defaultValue: true,
    }),
  },
  async run(context) {
    const {
      files,
      signers,
      elements,
      brand_name,
      language,
      subject_signer,
      message_signer,
      expiration_days,
      lock_order,
      signer_reminders,
      signer_reminder_days_cycle,
      certified,
    } = context.propsValue;

    const uploads = rowFiles({ rows: files, label: 'PDF Files' });
    const draft = signatureBodyOf({
      signers,
      elements,
      options: {
        brand_name,
        language,
        subject_signer,
        message_signer,
        expiration_days,
        lock_order,
        signer_reminders,
        signer_reminder_days_cycle,
        certified,
      },
    });

    return iLoveApi.createSignatureRequest({
      publicKey: context.auth.secret_text,
      region: regionOf(context.propsValue.region),
      uploads,
      draft,
    });
  },
});
