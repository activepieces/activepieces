import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import {
  AppConnectionValueForAuthProperty,
  createTrigger,
  OAuth2PropertyValue,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { footballFanAuth, listEvents } from '../common';

type Kind = 'posts' | 'comments' | 'gifts';

const polling = (kind: Kind): Polling<AppConnectionValueForAuthProperty<typeof footballFanAuth>, Record<string, never>> => ({
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth }) => {
    const items = await listEvents(auth as unknown as OAuth2PropertyValue, kind);
    return items.map((x) => ({ epochMilliSeconds: Date.parse(x.at), data: x }));
  },
});

const sample = {
  id: '01a2959f-de61-7ef4-a30b-502e01dab1d4',
  at: '2026-12-20T21:00:00.000Z',
  postId: '01a2959f-de61-7ef4-a30b-502e01dab1d4',
  url: 'https://app.footballfanapp.com/p/01a2959f-de61-7ef4-a30b-502e01dab1d4',
  text: 'What a finish!',
  username: 'fan123',
  gift: null,
};

const make = (kind: Kind, name: string, displayName: string, description: string) => {
  const p = polling(kind);
  return createTrigger({
    auth: footballFanAuth,
    name,
    displayName,
    description,
    props: {},
    sampleData: kind === 'gifts' ? { ...sample, text: null, gift: { key: 'golden-boot', quantity: 1, coins: 50 } } : sample,
    type: TriggerStrategy.POLLING,
    async test(ctx) {
      return pollingHelper.test(p, ctx);
    },
    async onEnable(ctx) {
      await pollingHelper.onEnable(p, { auth: ctx.auth, store: ctx.store, propsValue: ctx.propsValue });
    },
    async onDisable(ctx) {
      await pollingHelper.onDisable(p, { auth: ctx.auth, store: ctx.store, propsValue: ctx.propsValue });
    },
    async run(ctx) {
      return pollingHelper.poll(p, ctx);
    },
  });
};

export const newPost = make('posts', 'new_post', 'New Post', 'Starts when you publish a post.');
export const newComment = make('comments', 'new_comment', 'New Comment', 'Starts when a fan comments on one of your posts.');
export const newGift = make('gifts', 'new_gift', 'New Gift', 'Starts when a fan sends a gift on one of your posts.');
