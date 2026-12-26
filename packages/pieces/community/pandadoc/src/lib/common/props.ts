import { Property } from '@activepieces/pieces-framework';

function documentId() {
  return Property.ShortText({
    displayName: 'Document ID',
    description: 'From a trigger, a create step or Find Documents.',
    required: true,
  });
}

function contactId() {
  return Property.ShortText({
    displayName: 'Contact ID',
    description: 'From Find Contacts or Create or Update Contact.',
    required: true,
  });
}

function recipients() {
  return Property.Array({
    displayName: 'Recipients',
    description: 'Each needs an email or phone. Role must match a field tag role.',
    required: true,
    properties: {
      email: Property.ShortText({ displayName: 'Email', placeholder: 'jane@example.com', required: false }),
      phone: Property.ShortText({ displayName: 'Phone', placeholder: '+14155550123', required: false }),
      first_name: Property.ShortText({ displayName: 'First Name', required: false }),
      last_name: Property.ShortText({ displayName: 'Last Name', required: false }),
      role: Property.ShortText({ displayName: 'Role', description: 'Empty: added as CC.', placeholder: 'Client', required: false }),
      signing_order: Property.Number({ displayName: 'Signing Order', description: 'Lower numbers sign first.', required: false }),
    },
  });
}

function fieldValues() {
  return Property.Object({
    displayName: 'Field Values',
    description: 'Add every field tag in the file with a value, or creation can fail.',
    required: false,
  });
}

function waitUntilReady() {
  return Property.Checkbox({
    displayName: 'Wait Until Ready to Send',
    description: 'Waits until a Send Document step can follow. Fails after 90 seconds.',
    required: false,
    defaultValue: true,
  });
}

function resultsPerPage() {
  return Property.Number({
    displayName: 'Results per Page',
    description: '1 to 100, default 50.',
    required: false,
    width: 'half',
  });
}

function page() {
  return Property.Number({
    displayName: 'Page',
    description: 'Starts at 1.',
    required: false,
    width: 'half',
  });
}

export const pandadocProps = { documentId, recipients, fieldValues, waitUntilReady, contactId, resultsPerPage, page };
