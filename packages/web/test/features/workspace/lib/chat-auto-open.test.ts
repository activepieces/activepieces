/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';

import {
  ChatArea,
  chatAutoOpen,
} from '@/features/workspace/lib/chat-auto-open';

const wide = { viewportWidth: 2400, railOpen: true, dockWidth: 372 };

const PAGES = {
  automations: ['/projects/p1/automations', { shell: 'project' }],
  agents: ['/agents', { shell: 'project' }],
  tables: ['/projects/p1/tables', { shell: 'project' }],
  connections: ['/projects/p1/connections', { shell: 'project' }],
  releases: ['/projects/p1/releases', { shell: 'project' }],
  runs: ['/projects/p1/runs', { shell: 'project' }],
  users: ['/platform/users', { shell: 'platform' }],
  builder: ['/projects/p1/flows/f1', { shell: 'builder' }],
} as const;

function page(name: keyof typeof PAGES) {
  const [pathname, handle] = PAGES[name];
  return chatAutoOpen.pageFor({ pathname, handle });
}

function areaPage(area: ChatArea | null) {
  return { area, minWidth: area === 'builder' ? 845 : 740 };
}

describe('chatAutoOpen.opensByDefault', () => {
  it.each<[string, ChatArea | null, ChatArea[], boolean, number, boolean]>([
    ['open on a wide window', 'flows', [], true, 2400, true],
    [
      'open in another area after one close',
      'agents',
      ['flows'],
      true,
      2400,
      true,
    ],
    [
      'closed in the area the user closed it',
      'flows',
      ['flows'],
      true,
      2400,
      false,
    ],
    [
      'closed everywhere after closes in two areas',
      'admin',
      ['flows', 'agents'],
      true,
      2400,
      false,
    ],
    ['closed when chat cannot answer', 'flows', [], false, 2400, false],
    ['closed on full-page chat and redirects', null, [], true, 2400, false],
    ['closed when page and dock do not fit', 'flows', [], true, 1280, false],
    ['closed on a phone', 'builder', [], true, 390, false],
    [
      'open in the builder when canvas and step panel fit',
      'builder',
      [],
      true,
      1600,
      true,
    ],
  ])('%s', (_, area, closedIn, canAnswer, viewportWidth, expected) => {
    expect(
      chatAutoOpen.opensByDefault({
        ...wide,
        page: areaPage(area),
        closedIn,
        canAnswer,
        viewportWidth,
      }),
    ).toBe(expected);
  });
});

describe('chatAutoOpen.opensByDefault with the sidebar folded for the dock', () => {
  it.each<[keyof typeof PAGES, number, boolean]>([
    ['automations', 1160, false],
    ['automations', 1170, true],
    ['agents', 1160, false],
    ['agents', 1170, true],
    ['tables', 1280, true],
    ['builder', 1280, true],
    ['builder', 1200, false],
    ['releases', 1280, true],
    ['runs', 1170, false],
    ['runs', 1280, true],
    ['connections', 1280, false],
    ['connections', 1366, true],
    ['users', 1366, false],
    ['users', 1440, true],
  ])('%s at %ipx opens: %s', (name, viewportWidth, expected) => {
    expect(
      chatAutoOpen.opensByDefault({
        ...wide,
        railOpen: false,
        page: page(name),
        closedIn: [],
        canAnswer: true,
        viewportWidth,
      }),
    ).toBe(expected);
  });
});

it('keeps admin closed at 1440 with the labelled sidebar', () => {
  expect(
    chatAutoOpen.opensByDefault({
      ...wide,
      page: page('users'),
      closedIn: [],
      canAnswer: true,
      viewportWidth: 1440,
    }),
  ).toBe(false);
});

describe('chatAutoOpen.pageFor', () => {
  it.each([
    ['/projects/p1/automations', { shell: 'project' }, 'flows'],
    ['/projects/p1/runs', { shell: 'project' }, 'flows'],
    ['/agents', { shell: 'project' }, 'agents'],
    ['/projects/p1/tables', { shell: 'project' }, 'tables'],
    ['/projects/p1/connections', { shell: 'project' }, 'other'],
    ['/platform/users', { shell: 'platform' }, 'admin'],
    ['/projects/p1/flows/f1', { shell: 'builder' }, 'builder'],
    ['/chat', { shell: 'project', chat: 'full' }, null],
    ['/', { shell: 'project', redirectOnly: true }, null],
  ] as const)('%s -> %s', (pathname, handle, expected) => {
    expect(chatAutoOpen.pageFor({ pathname, handle }).area).toBe(expected);
  });
});
