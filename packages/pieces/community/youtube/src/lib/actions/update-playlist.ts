import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { youtubeAuth } from '../common/auth';
import { updatePlaylistOutputSchema } from '../output-schemas';
import { youtubeClient } from '../common/client';

function asSuppliedText(value: string | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : value;
}

function findLanguage({
  localizations,
  language,
}: {
  localizations: PlaylistLocalizations;
  language: string | undefined;
}): string | undefined {
  return Object.keys(localizations).find(
    (key) => key.toLowerCase() === language?.toLowerCase()
  );
}

function mergeLocalizations({
  localizations,
  previous,
  snippet,
}: {
  localizations: PlaylistLocalizations;
  previous: PlaylistText & { defaultLanguage?: string };
  snippet: PlaylistSnippetPayload;
}): PlaylistLocalizations {
  const merged = { ...localizations };
  const { defaultLanguage: previousLanguage, title, description } = previous;
  if (
    previousLanguage &&
    previousLanguage.toLowerCase() !== snippet.defaultLanguage?.toLowerCase() &&
    findLanguage({ localizations, language: previousLanguage }) === undefined
  ) {
    merged[previousLanguage] = { title, description };
  }
  const currentKey = findLanguage({
    localizations,
    language: snippet.defaultLanguage,
  });
  if (currentKey !== undefined) {
    merged[currentKey] = {
      title: snippet.title,
      description: snippet.description,
    };
  }
  return merged;
}

function compareLanguages({
  previous,
  next,
}: {
  previous: string | undefined;
  next: string | undefined;
}): LanguageChange {
  if (!previous) {
    return 'was-unknown';
  }
  return previous.toLowerCase() === next?.toLowerCase() ? 'same' : 'switched';
}

function pickText({
  current,
  supplied,
  translation,
  languageChange,
}: {
  current: PlaylistText;
  supplied: PlaylistText;
  translation: PlaylistText | undefined;
  languageChange: LanguageChange;
}): PlaylistText {
  if (languageChange === 'switched' && translation) {
    return {
      title: supplied.title ?? translation.title ?? current.title,
      description: supplied.description ?? translation.description,
    };
  }
  const merged: PlaylistText = {
    title: supplied.title ?? current.title ?? translation?.title,
    description:
      supplied.description ?? current.description ?? translation?.description,
  };
  if (languageChange === 'was-unknown' && translation) {
    const titleIsLost =
      !supplied.title &&
      !!translation.title &&
      translation.title !== merged.title;
    const descriptionIsLost =
      !supplied.description &&
      !!translation.description &&
      translation.description !== merged.description;
    const missing = [
      ...(titleIsLost ? ['Title'] : []),
      ...(descriptionIsLost ? ['Description'] : []),
    ];
    if (missing.length > 0) {
      throw new Error(
        `This playlist already has a different translation in that language, and it would be overwritten. Fill in ${missing.join(
          ' and '
        )}, or set Default Language to the language the current title is written in.`
      );
    }
  }
  return merged;
}

async function readPlaylist({
  accessToken,
  playlistId,
  part,
}: {
  accessToken: string;
  playlistId: string;
  part: string;
}): Promise<Playlist> {
  const response = await youtubeClient.sendRequest<PlaylistListResponse>({
    accessToken,
    method: HttpMethod.GET,
    path: '/playlists',
    operation: 'Update Playlist (reading the current playlist)',
    queryParams: { part, id: playlistId },
  });
  const playlist = response.items?.[0];
  if (!playlist) {
    throw new Error(
      `Playlist "${playlistId}" was not found or is not owned by the connected YouTube account.`
    );
  }
  return playlist;
}

export const youtubeUpdatePlaylistAction = createAction({
  auth: youtubeAuth,
  outputSchema: updatePlaylistOutputSchema,
  name: 'update_playlist',
  classification: 'WRITE',
  displayName: 'Update Playlist',
  description:
    'Update the title, description, tags or privacy of an existing playlist.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Updates a playlist owned by the authenticated channel via playlists.update, reading the playlist first and merging only the fields you supply so untouched fields, including translated titles and descriptions, survive. Changing Default Language to one the playlist is already translated into makes that translation the title and description, unless you supply them. Use it to rename or re-describe an existing playlist; use Create Playlist for a new one. The playlist must belong to the connected account, and applying the same values again converges on the same state.',
    idempotent: true,
  },
  props: {
    playlistId: Property.ShortText({
      displayName: 'Playlist ID',
      description:
        'The playlist to update. This is the `list` parameter in a playlist URL (e.g. `PLbpi6ZahtOH6Ar_3GPy3workLYfGa7mGm`).',
      required: true,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      description: 'New title. Leave blank to keep the current title.',
      required: false,
    }),
    description: Property.LongText({
      displayName: 'Description',
      description:
        'New description. Leave blank to keep the current description.',
      required: false,
    }),
    tagsMode: Property.StaticDropdown({
      displayName: 'Tags Update Mode',
      description:
        'How to treat the Tags field. Leave Unchanged keeps the existing tags.',
      required: false,
      defaultValue: 'unchanged',
      options: {
        options: [
          { label: 'Leave unchanged', value: 'unchanged' },
          { label: 'Replace with the tags below', value: 'replace' },
          { label: 'Clear all tags', value: 'clear' },
        ],
      },
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Tags to set when Tags Update Mode is Replace.',
      required: false,
    }),
    privacyStatus: Property.StaticDropdown({
      displayName: 'Privacy Status',
      description: 'New privacy. Leave Unchanged keeps the current value.',
      required: false,
      defaultValue: 'unchanged',
      options: {
        options: [
          { label: 'Leave unchanged', value: 'unchanged' },
          { label: 'Private', value: 'private' },
          { label: 'Unlisted', value: 'unlisted' },
          { label: 'Public', value: 'public' },
        ],
      },
    }),
    defaultLanguage: Property.ShortText({
      displayName: 'Default Language',
      description:
        'Language code of the title, e.g. en. Blank keeps the current one.',
      required: false,
    }),
  },
  async run(context) {
    const accessToken = context.auth.access_token;
    const {
      playlistId,
      title,
      description,
      tagsMode,
      tags,
      privacyStatus,
      defaultLanguage,
    } = context.propsValue;

    const withTranslations = await readPlaylist({
      accessToken,
      playlistId,
      part: 'snippet,status,localizations',
    });
    const localizations = withTranslations.localizations ?? {};
    const hasLocalizations = Object.keys(localizations).length > 0;
    const part = hasLocalizations
      ? 'snippet,status,localizations'
      : 'snippet,status';
    const current = hasLocalizations
      ? withTranslations
      : await readPlaylist({ accessToken, playlistId, part });

    const previousLanguage = current.snippet?.defaultLanguage;
    const mergedLanguage = asSuppliedText(defaultLanguage?.trim()) ?? previousLanguage;
    if (hasLocalizations && !mergedLanguage) {
      throw new Error(
        'This playlist has translations but no default language, and YouTube would delete them on update. Set Default Language to the language the current title is written in.'
      );
    }

    const translationKey = findLanguage({
      localizations,
      language: mergedLanguage,
    });
    const text = pickText({
      current: current.snippet ?? {},
      supplied: {
        title: asSuppliedText(title),
        description: asSuppliedText(description),
      },
      translation:
        translationKey === undefined
          ? undefined
          : localizations[translationKey],
      languageChange: compareLanguages({
        previous: previousLanguage,
        next: mergedLanguage,
      }),
    });

    const mergedTitle = text.title;
    if (!mergedTitle) {
      throw new Error(
        'YouTube requires a playlist title. Provide a Title because the existing playlist has none.'
      );
    }

    const snippet: PlaylistSnippetPayload = { title: mergedTitle };

    if (text.description !== undefined) {
      snippet.description = text.description;
    }

    if (mergedLanguage !== undefined) {
      snippet.defaultLanguage = translationKey ?? mergedLanguage;
    }

    if (tagsMode === 'clear') {
      snippet.tags = [];
    } else if (tagsMode === 'replace') {
      snippet.tags = (tags ?? []).map((tag) => String(tag));
    } else if (current.snippet?.tags !== undefined) {
      snippet.tags = current.snippet.tags;
    }

    const mergedPrivacy =
      privacyStatus && privacyStatus !== 'unchanged'
        ? privacyStatus
        : current.status?.privacyStatus;

    const body: PlaylistUpdatePayload = { id: playlistId, snippet };
    if (mergedPrivacy !== undefined) {
      body.status = { privacyStatus: mergedPrivacy };
    }

    if (hasLocalizations) {
      body.localizations = mergeLocalizations({
        localizations,
        previous: current.snippet ?? {},
        snippet,
      });
    }

    return youtubeClient.sendRequest({
      accessToken,
      method: HttpMethod.PUT,
      path: '/playlists',
      operation: 'Update Playlist',
      queryParams: { part },
      body,
      ifMatch: current.etag,
    });
  },
});

type PlaylistSnippetPayload = {
  title: string;
  description?: string;
  defaultLanguage?: string;
  tags?: string[];
};

type PlaylistText = { title?: string; description?: string };

type LanguageChange = 'was-unknown' | 'same' | 'switched';

type PlaylistLocalizations = Record<string, PlaylistText>;

type PlaylistUpdatePayload = {
  id: string;
  snippet: PlaylistSnippetPayload;
  status?: { privacyStatus: string };
  localizations?: PlaylistLocalizations;
};

type Playlist = {
  id: string;
  etag?: string;
  snippet?: PlaylistText & { defaultLanguage?: string; tags?: string[] };
  status?: { privacyStatus?: string };
  localizations?: PlaylistLocalizations;
};

type PlaylistListResponse = { items?: Playlist[] };
