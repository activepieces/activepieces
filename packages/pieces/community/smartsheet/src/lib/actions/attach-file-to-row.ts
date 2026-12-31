import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod, HttpRequest } from '@activepieces/pieces-common';
import { smartsheetAuth } from '../auth';
import { smartsheetCommon } from '../common';

export const attachFileToRow = createAction({
  auth: smartsheetAuth,
  name: 'attach_file_to_row',
  classification: 'WRITE',
  displayName: 'Attach File to Row',
  description: 'Adds a file or link to a row.',
  audience: 'both',
  aiMetadata: { description: 'Attaches a file or link to a row in a Smartsheet sheet, identified by sheet ID and row ID. The attachment type switches between two modes: uploading a binary file (FILE), or linking an external URL such as a Box, Dropbox, Google Drive, OneDrive, or plain web link. Use to add supporting documents to a row. Not idempotent: each call adds another attachment.', idempotent: false },
  propertyGroups: [
    { key: 'row', display: 'section', label: 'Attach To', icon: 'file', props: ['sheet_id', 'row_id'] },
    { key: 'attachment', display: 'section', label: 'Attachment', icon: 'paperclip', props: ['attachment_type', 'file', 'url', 'attachment_name'] },
  ],
  props: {
    sheet_id: smartsheetCommon.sheet_id(),
    row_id: smartsheetCommon.row_id,

    attachment_type: Property.StaticDropdown({
      displayName: 'Attachment Type',
      required: true,
      defaultValue: 'FILE',
      options: {
        options: [
          { label: 'File Upload', value: 'FILE' },
          { label: 'Web Link', value: 'LINK' },
          { label: 'Box', value: 'BOX_COM' },
          { label: 'Dropbox', value: 'DROPBOX' },
          { label: 'Egnyte', value: 'EGNYTE' },
          { label: 'Evernote', value: 'EVERNOTE' },
          { label: 'Google Drive', value: 'GOOGLE_DRIVE' },
          { label: 'OneDrive', value: 'ONEDRIVE' },
        ],
      },
    }),

    // For file uploads
    file: Property.File({
      displayName: 'File',
      description: 'Used when Attachment Type is File Upload. Up to 30 MB.',
      required: false,
    }),

    // For URL attachments
    url: Property.ShortText({
      displayName: 'Link',
      description: 'Used for every type except File Upload.',
      placeholder: 'https://example.com/report.pdf',
      required: false,
    }),

    attachment_name: Property.ShortText({
      displayName: 'Attachment Name',
      description: 'Empty: uses the file name or the link.',
      required: false,
    }),

    // Advanced options
    attachment_sub_type: Property.StaticDropdown({
      displayName: 'Linked Item Type',
      description: 'Google Drive and Egnyte links only. Egnyte accepts only Folder.',
      advanced: true,
      required: false,
      options: {
        options: [
          { label: 'Document', value: 'DOCUMENT' },
          { label: 'Drawing', value: 'DRAWING' },
          { label: 'Folder', value: 'FOLDER' },
          { label: 'PDF', value: 'PDF' },
          { label: 'Presentation', value: 'PRESENTATION' },
          { label: 'Spreadsheet', value: 'SPREADSHEET' },
        ],
      },
    }),

    mime_type: Property.ShortText({
      displayName: 'MIME Type',
      description: 'Format of the file. Empty: set from the extension for common file types.',
      placeholder: 'application/pdf',
      advanced: true,
      required: false,
    }),
  },

  async run(context) {
    const {
      sheet_id,
      row_id,
      attachment_type,
      file,
      url,
      attachment_name,
      attachment_sub_type,
      mime_type,
    } = context.propsValue;

    // Validate input based on attachment type
    if (attachment_type === 'FILE') {
      if (!file) {
        throw new Error('Choose a file to attach, or pick another Attachment Type.');
      }
    } else {
      if (!url) {
        throw new Error('Enter the link to attach.');
      }

      // Validate URL format for specific types
      if (attachment_type === 'BOX_COM' && !url.includes('box.com')) {
        throw new Error('Box.com URLs should contain "box.com" in the domain');
      }
      if (attachment_type === 'DROPBOX' && !url.includes('dropbox.com')) {
        throw new Error('Dropbox URLs should contain "dropbox.com" in the domain');
      }
      if (attachment_type === 'GOOGLE_DRIVE' && !url.includes('drive.google.com') && !url.includes('docs.google.com')) {
        throw new Error('Google Drive URLs should contain "drive.google.com" or "docs.google.com" in the domain');
      }
      if (attachment_type === 'ONEDRIVE' && !url.includes('onedrive') && !url.includes('1drv.ms') && !url.includes('sharepoint.com')) {
        throw new Error('OneDrive URLs should contain "onedrive", "1drv.ms" or "sharepoint.com" in the domain');
      }
    }

    const apiUrl = `${smartsheetCommon.baseUrl}/sheets/${sheet_id}/rows/${row_id}/attachments`;

    try {
      let request: HttpRequest;

      if (attachment_type === 'FILE') {
        // File upload using multipart/form-data
        const formData = new FormData();

        // Determine MIME type
        const fileMimeType = mime_type || mimeTypeFromExtension(file?.extension);
        const fileName = attachment_name || file?.filename || 'attachment';

        // Create blob with proper MIME type
        const blob = new Blob([file!.data as unknown as ArrayBuffer], { type: fileMimeType });
        formData.append('file', blob, fileName);

        request = {
          method: HttpMethod.POST,
          url: apiUrl,
          headers: {
            'Authorization': `Bearer ${context.auth.secret_text}`,
            // Don't set Content-Type for FormData, let the browser set it with boundary
          },
          body: formData,
        };
      } else {
        // URL attachment using JSON
        const attachmentData: any = {
          attachmentType: attachment_type,
          url: url,
        };

        if (attachment_name) {
          attachmentData.name = attachment_name;
        }

        if (attachment_sub_type) {
          attachmentData.attachmentSubType = attachment_sub_type;
        }

        if (mime_type) {
          attachmentData.mimeType = mime_type;
        }

        request = {
          method: HttpMethod.POST,
          url: apiUrl,
          headers: {
            'Authorization': `Bearer ${context.auth.secret_text}`,
            'Content-Type': 'application/json',
          },
          body: attachmentData,
        };
      }

      const response = await httpClient.sendRequest(request);

      return {
        success: true,
        attachment: response.body.result,
        message: 'Attachment added successfully',
        attachment_id: response.body.result?.id,
        attachment_type: response.body.result?.attachmentType,
        attachment_name: response.body.result?.name,
        size_kb: response.body.result?.sizeInKb,
        created_at: response.body.result?.createdAt,
        created_by: response.body.result?.createdBy,
        version: response.body.version,
      };
    } catch (error: any) {
      if (error.response?.status === 400) {
        const errorBody = error.response.body;
        throw new Error(`Bad Request: ${errorBody?.message || 'Invalid attachment data or parameters'}`);
      } else if (error.response?.status === 403) {
        throw new Error('Insufficient permissions to add attachments to this sheet');
      } else if (error.response?.status === 404) {
        throw new Error('Sheet or row not found or you do not have access to it');
      } else if (error.response?.status === 413) {
        throw new Error('File size too large. Check Smartsheet file size limits for your plan.');
      } else if (error.response?.status === 415) {
        throw new Error('Unsupported media type. Check file format restrictions.');
      } else if (error.response?.status === 429) {
        throw new Error('Rate limit exceeded. Please try again later.');
      }

      throw new Error(`Failed to attach file: ${error.message}`);
    }
  },
});

function mimeTypeFromExtension(extension?: string): string {
  return MIME_TYPES.get((extension ?? '').replace('.', '').toLowerCase()) ?? 'application/octet-stream';
}

const MIME_TYPES = new Map([
  ['pdf', 'application/pdf'],
  ['doc', 'application/msword'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['xls', 'application/vnd.ms-excel'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['ppt', 'application/vnd.ms-powerpoint'],
  ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ['rtf', 'application/rtf'],
  ['json', 'application/json'],
  ['xml', 'application/xml'],
  ['zip', 'application/zip'],
  ['txt', 'text/plain'],
  ['csv', 'text/csv'],
  ['html', 'text/html'],
  ['md', 'text/markdown'],
  ['ics', 'text/calendar'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
  ['svg', 'image/svg+xml'],
  ['bmp', 'image/bmp'],
  ['tif', 'image/tiff'],
  ['tiff', 'image/tiff'],
  ['heic', 'image/heic'],
  ['mp3', 'audio/mpeg'],
  ['wav', 'audio/wav'],
  ['m4a', 'audio/mp4'],
  ['mp4', 'video/mp4'],
  ['mov', 'video/quicktime'],
  ['webm', 'video/webm'],
]);
