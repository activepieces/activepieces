import '../src';
import { HttpError } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wordpressCommon } from '../src/lib/common';
import { updateWordPressPost } from '../src/lib/actions/update-post.action';
import { auth, mockHttp, SITE, runAction } from './sweep-helpers';

afterEach(() => vi.restoreAllMocks());

const values = (p: { options: { options: { value: string }[] } }) =>
  p.options.options.map((o) => o.value);

describe('PIE-1660 status Trash', () => {
  it('Create Post status list does not offer trash', () => {
    expect(values(wordpressCommon.status)).not.toContain('trash');
  });

  it('Update Post still offers trash', () => {
    expect(values(wordpressCommon.updateStatus)).toContain('trash');
  });

  it('Update Post saves other changes then trashes', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: {}, body: { id: 7, status: 'trash' } }));
        await runAction({ action: updateWordPressPost, propsValue: { post: 7, title: 'New', status: 'trash' } });
    expect(sent.length).toBe(2);
    expect(sent[0].method).toBe('POST');
    expect(sent[0].body).toEqual({ title: 'New' });
    expect(sent[1].method).toBe('DELETE');
    expect(sent[1].url).toBe(`${SITE}/wp-json/wp/v2/posts/7`);
  });

  it('Update Post with only trash sends just the delete', async () => {
    const sent = mockHttp(() => ({ status: 200, headers: {}, body: { id: 7, status: 'trash' } }));
        await runAction({ action: updateWordPressPost, propsValue: { post: 7, status: 'trash' } });
    expect(sent.length).toBe(1);
    expect(sent[0].method).toBe('DELETE');
  });
});

describe('PIE-1660 trash failure after saving', () => {
  it('says the edits were saved and includes the vendor message', async () => {
    mockHttp((req) => {
      if (req.method === 'DELETE') {
        throw new HttpError({}, { status: 403, responseBody: { code: 'rest_cannot_delete', message: 'Sorry, you are not allowed to delete this post.' } });
      }
      return { status: 200, headers: {}, body: { id: 7 } };
    });
        await expect(runAction({ action: updateWordPressPost, propsValue: { post: 7, title: 'New', status: 'trash' } })).rejects.toThrow(
      /were saved, but moving it to the trash failed: .*not allowed to delete/,
    );
  });
});
