import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitValues } from '../common/values';

function unwrapData(body: unknown): unknown {
  return emailitClient.isRecord(body) && emailitClient.isRecord(body['data']) ? body['data'] : body;
}

export const getTemplateAction = createAction({
  auth: emailitAuth,
  name: 'get_template',
  displayName: 'Get Template',
  description: 'Fetch a single Emailit email template by ID or alias, including its HTML and text content.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Retrieves one Emailit email template by template ID (tem_...) or alias via GET /v2/templates/{id}, including subject, from, HTML, plain text, and published timestamp. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.template,
  propertyGroups: [
    { key: 'template', display: 'section', label: 'Template', icon: 'file', props: ['template_id'] },
  ],
  props: {
    template_id: Property.ShortText({
      displayName: 'Template ID or Alias',
      placeholder: 'welcome-email',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.template_id, label: 'Template ID or Alias' });
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.GET,
      path: `/templates/${segment}`,
    });
    return unwrapData(body);
  },
});

export const createTemplateAction = createAction({
  auth: emailitAuth,
  name: 'create_template',
  displayName: 'Create Template',
  description: 'Create a reusable email template in Emailit.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a new reusable email template in Emailit via POST /v2/templates with a name, unique alias, optional default sender/subject/reply-to, and HTML, plain text, or MJML body. Not idempotent because aliases must be unique. Needs a Full Access key.',
    idempotent: false,
  },
  outputSchema: emailitSchemas.template,
  propertyGroups: [
    { key: 'meta', display: 'section', label: 'Details', icon: 'file', props: ['name', 'alias', 'from', 'subject', 'reply_to', 'editor'] },
    { key: 'content', display: 'section', label: 'Content', icon: 'text', props: ['html', 'text'] },
  ],
  props: {
    name: Property.ShortText({ displayName: 'Template Name', placeholder: 'Welcome Email', required: true }),
    alias: Property.ShortText({ displayName: 'Alias', description: 'Unique slug used when sending with this template.', placeholder: 'welcome-email', required: true }),
    from: Property.ShortText({ displayName: 'Default From', placeholder: 'Acme <hello@acme.com>', required: false }),
    subject: Property.ShortText({ displayName: 'Default Subject', placeholder: 'Welcome to Acme, {{first_name}}!', required: false }),
    reply_to: Property.ShortText({ displayName: 'Default Reply-To', placeholder: 'support@acme.com', required: false }),
    editor: Property.StaticDropdown<'html' | 'text' | 'mjml'>({
      displayName: 'Editor Type',
      required: false,
      defaultValue: 'html',
      options: {
        disabled: false,
        options: [
          { label: 'HTML', value: 'html' },
          { label: 'Plain Text', value: 'text' },
          { label: 'MJML', value: 'mjml' },
        ],
      },
    }),
    html: Property.LongText({ displayName: 'HTML or MJML Body', required: false }),
    text: Property.LongText({ displayName: 'Plain-Text Body', required: false }),
  },
  async run({ auth, propsValue }) {
    const editor = propsValue.editor ?? 'html';
    const body = emailitValues.compact({
      name: emailitValues.requiredText({ value: propsValue.name, label: 'Template Name' }),
      alias: emailitValues.requiredText({ value: propsValue.alias, label: 'Alias' }),
      from: emailitValues.singleLine({ value: propsValue.from, label: 'Default From' }),
      subject: emailitValues.singleLine({ value: propsValue.subject, label: 'Default Subject' }),
      reply_to: emailitValues.singleLine({ value: propsValue.reply_to, label: 'Default Reply-To' }),
      editor,
      html: editor === 'mjml' ? undefined : emailitValues.optionalText(propsValue.html),
      source: editor === 'mjml' ? emailitValues.optionalText(propsValue.html) : undefined,
      text: emailitValues.optionalText(propsValue.text),
    });
    const response = await emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/templates',
      body,
      redactBody: true,
    });
    return unwrapData(response);
  },
});

export const updateTemplateAction = createAction({
  auth: emailitAuth,
  name: 'update_template',
  displayName: 'Update Template',
  description: 'Update an existing Emailit email template\'s metadata or body content.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Updates an existing Emailit template via POST /v2/templates/{id}. Only fields provided are modified; requires at least one change. Call Publish Template afterward if you want draft changes live. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.template,
  propertyGroups: [
    { key: 'meta', display: 'section', label: 'Details', icon: 'file', props: ['template_id', 'name', 'alias', 'from', 'subject', 'reply_to'] },
    { key: 'content', display: 'section', label: 'Content', icon: 'text', props: ['html', 'text'] },
  ],
  props: {
    template_id: Property.ShortText({ displayName: 'Template ID or Alias', required: true }),
    name: Property.ShortText({ displayName: 'Template Name', required: false }),
    alias: Property.ShortText({ displayName: 'Alias', required: false }),
    from: Property.ShortText({ displayName: 'Default From', required: false }),
    subject: Property.ShortText({ displayName: 'Default Subject', required: false }),
    reply_to: Property.ShortText({ displayName: 'Default Reply-To', required: false }),
    html: Property.LongText({ displayName: 'HTML Body', required: false }),
    text: Property.LongText({ displayName: 'Plain-Text Body', required: false }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.template_id, label: 'Template ID or Alias' });
    const body = emailitValues.compact({
      name: emailitValues.optionalText(propsValue.name),
      alias: emailitValues.optionalText(propsValue.alias),
      from: emailitValues.singleLine({ value: propsValue.from, label: 'Default From' }),
      subject: emailitValues.singleLine({ value: propsValue.subject, label: 'Default Subject' }),
      reply_to: emailitValues.singleLine({ value: propsValue.reply_to, label: 'Default Reply-To' }),
      html: emailitValues.optionalText(propsValue.html),
      text: emailitValues.optionalText(propsValue.text),
    });
    if (Object.keys(body).length === 0) {
      throw new Error('Provide at least one field to update on the template.');
    }
    const response = await emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: `/templates/${segment}`,
      body,
      redactBody: true,
    });
    return unwrapData(response);
  },
});

export const publishTemplateAction = createAction({
  auth: emailitAuth,
  name: 'publish_template',
  displayName: 'Publish Template',
  description: 'Publish the latest version of an Emailit template so Send Email uses it.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Publishes the latest saved version of an Emailit template via POST /v2/templates/{id}/publish so subsequent Send Email requests referencing this template use the new content. Safe to retry and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.template,
  propertyGroups: [
    { key: 'template', display: 'section', label: 'Template', icon: 'file', props: ['template_id'] },
  ],
  props: {
    template_id: Property.ShortText({ displayName: 'Template ID or Alias', required: true }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.template_id, label: 'Template ID or Alias' });
    const response = await emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: `/templates/${segment}/publish`,
    });
    return unwrapData(response);
  },
});

export const deleteTemplateAction = createAction({
  auth: emailitAuth,
  name: 'delete_template',
  displayName: 'Delete Template',
  description: 'Permanently delete an Emailit template by ID or alias.',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Deletes an Emailit email template via DELETE /v2/templates/{id}. If the template no longer exists, returns alreadyRemoved: true so retries stay idempotent. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.removed,
  propertyGroups: [
    { key: 'template', display: 'section', label: 'Template', icon: 'file', props: ['template_id'] },
  ],
  props: {
    template_id: Property.ShortText({ displayName: 'Template ID or Alias', required: true }),
  },
  async run({ auth, propsValue }) {
    const raw = emailitValues.requiredText({ value: propsValue.template_id, label: 'Template ID or Alias' });
    const segment = emailitClient.seg({ value: raw, label: 'Template ID or Alias' });
    try {
      const body = await emailitClient.request({
        auth,
        method: HttpMethod.DELETE,
        path: `/templates/${segment}`,
      });
      return emailitClient.isRecord(body)
        ? { ...body, deleted: true, alreadyRemoved: false }
        : { id: raw, deleted: true, alreadyRemoved: false };
    } catch (error) {
      if (emailitClient.statusOf(error) === 404) {
        return { id: raw, deleted: false, alreadyRemoved: true };
      }
      throw error;
    }
  },
});
