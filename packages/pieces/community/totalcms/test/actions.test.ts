import { PropertyType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { adjustNumberByIdAction } from '../src/lib/actions/ai/adjust-number-by-id';
import { createDeckItemByIdAction } from '../src/lib/actions/ai/create-deck-item-by-id';
import { findObjectsByIdAction } from '../src/lib/actions/ai/find-objects-by-id';
import { runAutomationByIdAction } from '../src/lib/actions/ai/run-automation-by-id';
import { updateObjectByIdAction } from '../src/lib/actions/ai/update-object-by-id';
import { uploadFileByIdAction } from '../src/lib/actions/ai/upload-file-by-id';
import { deleteObjectAction } from '../src/lib/actions/delete-object';
import { saveBlogPostAction } from '../src/lib/actions/save-blog-post';
import { saveDateAction } from '../src/lib/actions/save-date';
import { saveGalleryAction } from '../src/lib/actions/save-gallery';
import { saveImageAction } from '../src/lib/actions/save-image';
import { saveTextAction } from '../src/lib/actions/save-text';
import { saveToggleAction } from '../src/lib/actions/save-toggle';
import { API_KEY, context, stubFetch } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

const file = { filename: 'photo.png', extension: 'png', data: Buffer.from('png-bytes'), base64: Buffer.from('png-bytes').toString('base64') };

describe('typed save actions', () => {
  test('save_text upserts with PUT', async () => {
    const seen = stubFetch(() => ({ body: { data: { id: 'headline', text: 'Hello' } } }));
    const result = await saveTextAction.run(context({ collection: 'text', object_id: 'headline', text: 'Hello' }));
    expect(seen[0].method).toBe('PUT');
    expect(seen[0].json).toEqual({ text: 'Hello', id: 'headline' });
    expect(result).toEqual({ collection: 'text', id: 'headline', text: 'Hello' });
  });

  test('save_toggle sends a boolean status', async () => {
    const seen = stubFetch(() => ({ body: { data: { id: 'banner', status: false } } }));
    await saveToggleAction.run(context({ collection: 'toggle', object_id: 'banner', status: false }));
    expect(seen[0].json).toEqual({ status: false, id: 'banner' });
  });

  test('save_date validates and normalises the date', async () => {
    const seen = stubFetch(() => ({ body: { data: { id: 'launch', date: '2026-12-31T18:00:00+00:00' } } }));
    await saveDateAction.run(context({ collection: 'date', object_id: 'launch', date: '2026-12-31T18:00:00Z' }));
    expect(seen[0].json).toEqual({ date: '2026-12-31T18:00:00.000Z', id: 'launch' });
    await expect(saveDateAction.run(context({ collection: 'date', object_id: 'launch', date: 'soon' }))).rejects.toThrow('not a valid date');
    expect(seen).toHaveLength(1);
  });
});

describe('save_blog_post', () => {
  test('updates only the given fields of an existing post', async () => {
    const seen = stubFetch((request) =>
      request.method === 'GET' ? { body: { data: { id: 'hello', title: 'Hello' } } } : { body: { data: { id: 'hello', title: 'Hello', summary: 'New' } } },
    );
    const result = await saveBlogPostAction.run(context({ collection: 'blog', post_id: 'hello', summary: 'New', categories: '', tags: undefined }));
    expect(seen.map((request) => request.method)).toEqual(['GET', 'PATCH']);
    expect(seen[1].json).toEqual({ summary: 'New' });
    expect(result).toMatchObject({ result: 'updated', collection: 'blog', id: 'hello' });
  });

  test('creates a new post with the given id, published by default', async () => {
    const seen = stubFetch((request) =>
      request.method === 'GET' ? { status: 404, body: { error: { message: 'Not Found' } } } : { body: { data: { id: 'new-post', title: 'New' } } },
    );
    const result = await saveBlogPostAction.run(
      context({ collection: 'blog', post_id: 'new-post', title: 'New', categories: 'News, Tech', featured: 'yes', draft: 'draft' }),
    );
    expect(seen[1].method).toBe('POST');
    expect(seen[1].path).toBe('/api/collections/blog');
    expect(seen[1].json).toEqual({ id: 'new-post', draft: true, title: 'New', categories: ['News', 'Tech'], featured: true });
    expect(result).toMatchObject({ result: 'created' });
  });

  test('requires a title to create', async () => {
    const seen = stubFetch(() => ({ status: 404, body: {} }));
    await expect(saveBlogPostAction.run(context({ collection: 'blog', post_id: 'x', summary: 's' }))).rejects.toThrow('Title is required');
    expect(seen.filter((request) => request.method !== 'GET')).toHaveLength(0);
  });

  test('without a post id it creates and lets Total CMS make the slug', async () => {
    const seen = stubFetch(() => ({ body: { data: { id: 'my-title', title: 'My Title' } } }));
    await saveBlogPostAction.run(context({ collection: 'blog', title: 'My Title' }));
    expect(seen).toHaveLength(1);
    expect(seen[0].json).toEqual({ draft: false, title: 'My Title' });
  });

  test('accepts categories and tags passed as a string expression', async () => {
    const seen = stubFetch(() => ({ body: { data: { id: 'my-title', title: 'My Title' } } }));
    await saveBlogPostAction.run(context({ collection: 'blog', title: 'My Title', categories: '["News","Tech"]', tags: 'a, b' }));
    expect(seen[0].json).toEqual({ draft: false, title: 'My Title', categories: ['News', 'Tech'], tags: ['a', 'b'] });
  });

  test('categories and tags are text inputs, so the engine accepts typed and mapped values', () => {
    expect(saveBlogPostAction.props.categories.type).toBe(PropertyType.SHORT_TEXT);
    expect(saveBlogPostAction.props.tags.type).toBe(PropertyType.SHORT_TEXT);
  });

  test('keeps commas inside list entries and splits only plain text', async () => {
    const seen = stubFetch(() => ({ body: { data: { id: 'my-title', title: 'My Title' } } }));
    await saveBlogPostAction.run(context({ collection: 'blog', title: 'My Title', categories: '["News, Events","Tech"]', tags: 'one,  two ,' }));
    await saveBlogPostAction.run(context({ collection: 'blog', title: 'My Title', categories: ['News, Events'] }));
    expect(seen[0].json).toEqual({ draft: false, title: 'My Title', categories: ['News, Events', 'Tech'], tags: ['one', 'two'] });
    expect(seen[1].json).toEqual({ draft: false, title: 'My Title', categories: ['News, Events'] });
  });
});

describe('uploads', () => {
  test('save_image sends multipart under the field name and saves alt text', async () => {
    const seen = stubFetch((request) =>
      request.method === 'POST'
        ? { body: { data: { id: 'hero', image: { name: 'photo.png', alt: '' } }, meta: { preview: '/imageworks/image/hero/image.png?w=600' } } }
        : { body: { data: { id: 'hero', image: { name: 'photo.png', alt: 'Sunset' } } } },
    );
    const result = await saveImageAction.run(context({ collection: 'image', object_id: 'hero', file, alt: 'Sunset' }));
    expect(seen[0].path).toBe('/api/collections/image/hero/image');
    expect(seen[0].headers.get('content-type')).toContain('multipart/form-data');
    expect(seen[0].text).toContain('name="image"; filename="photo.png"');
    expect(seen[1].method).toBe('PATCH');
    expect(seen[1].path).toBe('/api/collections/image/hero/image');
    expect(seen[1].json).toEqual({ alt: 'Sunset' });
    expect(result).toMatchObject({ preview_url: 'https://cms.example.com/imageworks/image/hero/image.png?w=600', warning: null });
  });

  test('save_gallery sets alt on the newly added image and reports alt failures as a warning', async () => {
    const seen = stubFetch((request) =>
      request.method === 'POST'
        ? { body: { data: { id: 'g', gallery: [{ name: 'old.png' }, { name: 'photo-2.png' }] } } }
        : { status: 500, body: { error: { message: 'disk full' } } },
    );
    const result = await saveGalleryAction.run(context({ collection: 'gallery', object_id: 'g', file, alt: 'Alt' }));
    expect(seen[1].path).toBe('/api/collections/gallery/g/gallery/photo-2.png');
    expect(result).toMatchObject({ id: 'g', warning: expect.stringContaining('disk full') });
  });

  test('upload by URL sends JSON and a depot folder targets the last folder segment', async () => {
    const seen = stubFetch(() => ({ body: { data: { id: 'docs', depot: { files: [] } } } }));
    await uploadFileByIdAction.run(
      context({ collection: 'depot', object_id: 'docs', field: 'depot', file_url: 'https://files.example.com/a.pdf', folder: '2026/reports' }),
    );
    expect(seen[0].path).toBe('/api/collections/depot/docs/depot/2026/reports');
    expect(seen[0].json).toEqual({ reports: 'https://files.example.com/a.pdf' });
  });

  test('refuses both a file and a URL, or neither, and folder traversal', async () => {
    const seen = stubFetch(() => ({ body: {} }));
    await expect(uploadFileByIdAction.run(context({ collection: 'c', object_id: 'o', field: 'f', file, file_url: 'https://x.io/a' }))).rejects.toThrow('not both');
    await expect(uploadFileByIdAction.run(context({ collection: 'c', object_id: 'o', field: 'f' }))).rejects.toThrow('Provide a file');
    await expect(uploadFileByIdAction.run(context({ collection: 'c', object_id: 'o', field: 'f', file_url: 'file:///etc/passwd' }))).rejects.toThrow('http');
    await expect(uploadFileByIdAction.run(context({ collection: 'c', object_id: 'o', field: 'f', file, folder: '../x' }))).rejects.toThrow('not valid');
    expect(seen).toHaveLength(0);
  });
});

describe('generic object actions', () => {
  test('find_objects_by_id validates limit and reports paging', async () => {
    const seen = stubFetch(() => ({ body: { data: [{ id: 'a' }, { id: 'b' }], meta: { pagination: { total: 5 } } } }));
    const result = await findObjectsByIdAction.run(context({ collection: 'blog', limit: 2, offset: 2, sort: '-created' }));
    expect(result).toMatchObject({ count: 2, total: 5, has_more: true, next_offset: 4 });
    await expect(findObjectsByIdAction.run(context({ collection: 'blog', limit: 500 }))).rejects.toThrow('from 1 to 100');
    expect(seen).toHaveLength(1);
  });

  test('update_object_by_id patches existing objects and refuses id changes', async () => {
    const seen = stubFetch((request) => (request.method === 'GET' ? { body: { data: { id: 'a' } } } : { body: { data: { id: 'a', title: 'T' } } }));
    const result = await updateObjectByIdAction.run(context({ collection: 'blog', object_id: 'a', fields: '{"title":"T","id":"a"}' }));
    expect(seen[1].method).toBe('PATCH');
    expect(seen[1].json).toEqual({ title: 'T' });
    expect(result).toEqual({ collection: 'blog', id: 'a', object: { id: 'a', title: 'T' } });
    await expect(updateObjectByIdAction.run(context({ collection: 'blog', object_id: 'a', fields: { id: 'b' } }))).rejects.toThrow('cannot be changed');
    await expect(updateObjectByIdAction.run(context({ collection: 'blog', object_id: 'a', fields: {} }))).rejects.toThrow('empty');
  });

  test('update_object_by_id fails clearly when the object is missing', async () => {
    const seen = stubFetch(() => ({ status: 404, body: { error: { message: 'Not Found' } } }));
    await expect(updateObjectByIdAction.run(context({ collection: 'blog', object_id: 'gone', fields: { title: 'x' } }))).rejects.toThrow('was not found');
    expect(seen.filter((request) => request.method === 'PATCH')).toHaveLength(0);
  });

  test('adjust_number_by_id calls increment with the amount and rejects non-positive amounts', async () => {
    const seen = stubFetch(() => ({ body: { property: 'views', value: 12 } }));
    const result = await adjustNumberByIdAction.run(context({ collection: 'stats', object_id: 'home', field: 'views', direction: 'increment', amount: 2 }));
    expect(seen[0].method).toBe('POST');
    expect(seen[0].path).toBe('/api/collections/stats/home/views/increment/2');
    expect(result).toEqual({ collection: 'stats', id: 'home', field: 'views', value: 12 });
    await expect(adjustNumberByIdAction.run(context({ collection: 'stats', object_id: 'home', field: 'views', direction: 'increment', amount: 0 }))).rejects.toThrow('whole number of 1 or more');
    await expect(adjustNumberByIdAction.run(context({ collection: 'stats', object_id: 'home', field: 'views', direction: 'increment', amount: 2.5 }))).rejects.toThrow('whole number of 1 or more');
    expect(seen).toHaveLength(1);
  });

  test('find_objects_by_id refuses a search combined with filters', async () => {
    const seen = stubFetch(() => ({ body: { data: [], meta: { pagination: { total: 0 } } } }));
    await expect(findObjectsByIdAction.run(context({ collection: 'blog', search: 'tutorial', include: 'draft:false' }))).rejects.toThrow('cannot be combined');
    expect(seen).toHaveLength(0);
    await findObjectsByIdAction.run(context({ collection: 'blog', include: 'draft:false' }));
    expect(seen).toHaveLength(1);
  });

  test('delete_object refuses a missing object and deletes an existing one', async () => {
    const seen = stubFetch((request) => (request.method === 'GET' ? { body: { data: { id: 'a' } } } : { body: { deleted: true } }));
    const result = await deleteObjectAction.run(context({ collection: 'blog', object_id: 'a' }));
    expect(seen.map((request) => request.method)).toEqual(['GET', 'DELETE']);
    expect(result).toEqual({ deleted: true, collection: 'blog', id: 'a' });
    stubFetch(() => ({ status: 404, body: {} }));
    await expect(deleteObjectAction.run(context({ collection: 'blog', object_id: 'a' }))).rejects.toThrow('not found');
  });
});

describe('installs in a folder', () => {
  test('save_image builds the preview URL without repeating the folder', async () => {
    const auth = { type: 'CUSTOM_AUTH', props: { domain: 'https://example.com/rw_common/plugins/stacks/tcms', apiKey: API_KEY } };
    const seen = stubFetch(() => ({
      body: { data: { id: 'hero', image: { name: 'photo.png' } }, meta: { preview: '/rw_common/plugins/stacks/tcms/imageworks/image/hero/image.png?w=600' } },
    }));
    const result = await saveImageAction.run({ ...context({ collection: 'image', object_id: 'hero', file }), auth });
    expect(seen[0].path).toBe('/rw_common/plugins/stacks/tcms/api/collections/image/hero/image');
    expect(result).toMatchObject({ preview_url: 'https://example.com/rw_common/plugins/stacks/tcms/imageworks/image/hero/image.png?w=600' });
  });
});

describe('deck items', () => {
  test('create_deck_item_by_id posts the item with the given ID', async () => {
    const seen = stubFetch(() => ({ status: 201, body: { data: { id: 'home', slides: { intro: { id: 'intro', title: 'Hi' } } } } }));
    const result = await createDeckItemByIdAction.run(context({ collection: 'pages', object_id: 'home', field: 'slides', item_id: ' intro ', fields: '{"title":"Hi"}' }));
    expect(seen).toHaveLength(1);
    expect(seen[0].method).toBe('POST');
    expect(seen[0].path).toBe('/api/collections/pages/home/slides/deck');
    expect(seen[0].json).toEqual({ title: 'Hi', id: 'intro' });
    expect(result).toMatchObject({ collection: 'pages', id: 'home', field: 'slides', item_id: 'intro', item: { id: 'intro', title: 'Hi' } });
  });

  test('create_deck_item_by_id reports the ID Total CMS generated', async () => {
    const seen = stubFetch((request) =>
      request.method === 'GET'
        ? { body: { data: { id: 'home', slides: { item_old: { id: 'item_old' } } } } }
        : { status: 201, body: { data: { id: 'home', slides: { item_old: { id: 'item_old' }, item_new: { id: 'item_new', title: 'Hi' } } } } },
    );
    const result = await createDeckItemByIdAction.run(context({ collection: 'pages', object_id: 'home', field: 'slides', fields: { title: 'Hi' } }));
    expect(seen.map((request) => request.method)).toEqual(['GET', 'POST']);
    expect(seen[1].json).toEqual({ title: 'Hi' });
    expect(result).toMatchObject({ item_id: 'item_new', item: { id: 'item_new', title: 'Hi' } });
    await expect(createDeckItemByIdAction.run(context({ collection: 'pages', object_id: 'home', field: 'slides', fields: {} }))).rejects.toThrow('empty');
  });
});

describe('automations', () => {
  test('run_automation_by_id posts to the site root and reports a queued run', async () => {
    const seen = stubFetch(() => ({ status: 202, body: { runId: 'run_1', status: 'queued' } }));
    const result = await runAutomationByIdAction.run(context({ automation: 'order-sync', payload: '{"order_id":42}' }));
    expect(seen[0].method).toBe('POST');
    expect(seen[0].path).toBe('/automations/order-sync');
    expect(seen[0].headers.get('x-api-key')).toBe(API_KEY);
    expect(seen[0].json).toEqual({ order_id: 42 });
    expect(result).toEqual({ automation: 'order-sync', run_id: 'run_1', status: 'queued', queued: true, result: null });
  });

  test('run_automation_by_id returns a synchronous result and explains failures', async () => {
    stubFetch(() => ({ body: { runId: 'run_2', status: 'success', return: { received: 42 }, exception: null } }));
    const result = await runAutomationByIdAction.run(context({ automation: 'order-sync' }));
    expect(result).toEqual({ automation: 'order-sync', run_id: 'run_2', status: 'success', queued: false, result: { received: 42 } });
    stubFetch(() => ({ status: 404, body: { error: { message: 'No enabled webhook automation found for this URL.' } } }));
    await expect(runAutomationByIdAction.run(context({ automation: 'missing' }))).rejects.toThrow('has no webhook to call');
    stubFetch(() => ({ status: 500, body: { runId: 'run_3', status: 'failed', return: null, exception: 'Order not found' } }));
    await expect(runAutomationByIdAction.run(context({ automation: 'order-sync' }))).rejects.toThrow('Order not found');
    await expect(runAutomationByIdAction.run(context({ automation: 'order-sync', payload: '[1]' }))).rejects.toThrow('JSON object');
  });
});
