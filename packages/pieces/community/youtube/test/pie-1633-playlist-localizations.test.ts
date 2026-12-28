import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient, HttpMethod, HttpRequest } from '@activepieces/pieces-common';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { youtubeUpdatePlaylistAction } from '../src/lib/actions/update-playlist';

function mockPlaylist(playlist: Record<string, unknown>): HttpRequest[] {
  const requests: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    requests.push(request);
    const parts = String(request.queryParams?.['part']).split(',');
    const visible = Object.fromEntries(
      Object.entries(playlist).filter(([key]) => ['id', 'etag', ...parts].includes(key))
    );
    return {
      status: 200,
      headers: {},
      body: request.method === HttpMethod.GET ? { items: [{ ...visible, etag: `etag of ${parts}` }] } : { id: 'PL1' },
    };
  });
  return requests;
}

function updatePlaylist(propsValue: Record<string, unknown>) {
  const context = {
    ...createMockActionContext({ propsValue: { playlistId: 'PL1', ...propsValue } }),
    auth: { access_token: 'token' },
  };
  return Reflect.apply(youtubeUpdatePlaylistAction.run, youtubeUpdatePlaylistAction, [context]);
}

function findPut(requests: HttpRequest[]) {
  return requests.find((request) => request.method === HttpMethod.PUT);
}

const translatedPlaylist = {
  id: 'PL1',
  etag: 'etag-1',
  snippet: { title: 'Recipes', description: 'Easy meals', defaultLanguage: 'en' },
  status: { privacyStatus: 'public' },
  localizations: {
    en: { title: 'Recipes', description: 'Easy meals' },
    es: { title: 'Recetas', description: 'Comidas simples' },
    fr: { title: 'Recettes', description: 'Repas simples' },
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1633 Update Playlist keeps translations', () => {
  it('sends every translation back when only the privacy changes', async () => {
    const requests = mockPlaylist(translatedPlaylist);

    await updatePlaylist({ privacyStatus: 'private' });

    const put = findPut(requests);
    expect(put?.queryParams?.['part']).toBe('snippet,status,localizations');
    expect(put?.body).toEqual({
      id: 'PL1',
      snippet: { title: 'Recipes', description: 'Easy meals', defaultLanguage: 'en' },
      status: { privacyStatus: 'private' },
      localizations: translatedPlaylist.localizations,
    });
    expect(put?.headers?.['If-Match']).toBe('etag of snippet,status,localizations');
  });

  it('moves the default-language entry to the new title and leaves the others alone', async () => {
    const requests = mockPlaylist(translatedPlaylist);

    await updatePlaylist({ title: 'Quick recipes' });

    expect(findPut(requests)?.body).toMatchObject({
      snippet: { title: 'Quick recipes', description: 'Easy meals' },
      localizations: {
        en: { title: 'Quick recipes', description: 'Easy meals' },
        es: { title: 'Recetas', description: 'Comidas simples' },
        fr: { title: 'Recettes', description: 'Repas simples' },
      },
    });
  });

  it('does not add a default-language entry that YouTube did not return', async () => {
    const { es } = translatedPlaylist.localizations;
    const requests = mockPlaylist({ ...translatedPlaylist, localizations: { es } });

    await updatePlaylist({ title: 'Quick recipes' });

    expect(findPut(requests)?.body).toHaveProperty('localizations', { es });
  });

  it('stops before the write when translations exist without a default language', async () => {
    const requests = mockPlaylist({
      ...translatedPlaylist,
      snippet: { title: 'Recipes' },
    });

    await expect(updatePlaylist({ title: 'Quick recipes' })).rejects.toThrow(/Default Language/);
    expect(findPut(requests)).toBeUndefined();
  });

  it('uses the supplied default language when the playlist has none', async () => {
    const requests = mockPlaylist({
      ...translatedPlaylist,
      snippet: { title: 'Recipes' },
    });

    await updatePlaylist({ defaultLanguage: 'en' });

    expect(findPut(requests)?.body).toMatchObject({
      snippet: { title: 'Recipes', defaultLanguage: 'en' },
      localizations: translatedPlaylist.localizations,
    });
  });

  it.each([
    [{ defaultLanguage: 'es' }, /Title and Description/],
    [{ defaultLanguage: 'es', title: 'Recetas rapidas' }, /Fill in Description,/],
  ])('stops when text of an unknown language would replace a different translation: %j', async (input, message) => {
    const requests = mockPlaylist({
      ...translatedPlaylist,
      snippet: { title: 'Recipes', description: 'Easy meals' },
    });

    await expect(updatePlaylist(input)).rejects.toThrow(message);
    expect(findPut(requests)).toBeUndefined();
  });

  it('does not mix languages when the translation has no description', async () => {
    const { en } = translatedPlaylist.localizations;
    const requests = mockPlaylist({ ...translatedPlaylist, localizations: { en, es: { title: 'Recetas' } } });

    await updatePlaylist({ defaultLanguage: 'es' });

    expect(findPut(requests)?.body).toHaveProperty('snippet', { title: 'Recetas', defaultLanguage: 'es' });
  });

  it('takes the etag from a read of the same parts it writes', async () => {
    const requests = mockPlaylist({ id: 'PL1', etag: 'etag-1', snippet: { title: 'Recipes' } });

    await updatePlaylist({ title: 'Quick recipes' });

    expect(requests.map((request) => request.queryParams?.['part'])).toEqual([
      'snippet,status,localizations',
      'snippet,status',
      'snippet,status',
    ]);
    expect(findPut(requests)?.headers?.['If-Match']).toBe('etag of snippet,status');
  });

  it('replaces only the translation of the language it is told the title is in', async () => {
    const requests = mockPlaylist(translatedPlaylist);

    await updatePlaylist({ title: 'Recetas rapidas', defaultLanguage: 'es' });

    expect(findPut(requests)?.body).toMatchObject({
      snippet: { title: 'Recetas rapidas', defaultLanguage: 'es' },
      localizations: {
        en: { title: 'Recipes', description: 'Easy meals' },
        es: { title: 'Recetas rapidas', description: 'Comidas simples' },
        fr: { title: 'Recettes', description: 'Repas simples' },
      },
    });
  });

  it.each(['es', 'ES', ' es '])('uses the existing translation when only Default Language changes to %s', async (defaultLanguage) => {
    const requests = mockPlaylist(translatedPlaylist);

    await updatePlaylist({ defaultLanguage });

    const body = findPut(requests)?.body;
    expect(body).toMatchObject({
      snippet: { title: 'Recetas', description: 'Comidas simples', defaultLanguage: 'es' },
    });
    expect(body).toHaveProperty('localizations', translatedPlaylist.localizations);
  });

  it('keeps the old default language when it switches to a language with no translation', async () => {
    const requests = mockPlaylist(translatedPlaylist);

    await updatePlaylist({ title: 'Rezepte', description: 'Einfache Gerichte', defaultLanguage: 'de' });

    const body = findPut(requests)?.body;
    expect(body).toMatchObject({
      snippet: { title: 'Rezepte', description: 'Einfache Gerichte', defaultLanguage: 'de' },
    });
    expect(body).toHaveProperty('localizations', translatedPlaylist.localizations);
  });

  it('keeps the old default text when it switches language and the old one has no translation entry', async () => {
    const { es, fr } = translatedPlaylist.localizations;
    const requests = mockPlaylist({ ...translatedPlaylist, localizations: { es, fr } });

    await updatePlaylist({
      title: 'Recetas rapidas',
      description: 'Comidas faciles',
      defaultLanguage: 'es',
    });

    expect(findPut(requests)?.body).toHaveProperty('localizations', {
      en: { title: 'Recipes', description: 'Easy meals' },
      es: { title: 'Recetas rapidas', description: 'Comidas faciles' },
      fr,
    });
  });

  it.each([undefined, {}])(
    'does not send the localizations part when the playlist has %j',
    async (localizations) => {
      const requests = mockPlaylist({
        id: 'PL1',
        snippet: { title: 'Recipes' },
        status: { privacyStatus: 'public' },
        ...(localizations ? { localizations } : {}),
      });

      await updatePlaylist({ title: 'Quick recipes' });

      const put = findPut(requests);
      expect(put?.queryParams?.['part']).toBe('snippet,status');
      expect(put?.body).not.toHaveProperty('localizations');
    }
  );
});
