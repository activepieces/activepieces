/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';

import {
  ChatArea,
  chatAutoOpen,
} from '@/features/workspace/lib/chat-auto-open';

const wide = { viewportWidth: 2400, railOpen: true, dockWidth: 372 };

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
    [
      'closed on admin at 1440 with the labelled sidebar',
      'admin',
      [],
      true,
      1440,
      false,
    ],
  ])('%s', (_, area, closedIn, canAnswer, viewportWidth, expected) => {
    expect(
      chatAutoOpen.opensByDefault({
        ...wide,
        area,
        closedIn,
        canAnswer,
        viewportWidth,
      }),
    ).toBe(expected);
  });
});

describe('chatAutoOpen.opensByDefault with the sidebar folded for the dock', () => {
  it.each<[ChatArea, number, boolean]>([
    ['flows', 1280, true],
    ['agents', 1280, true],
    ['tables', 1280, true],
    ['builder', 1280, true],
    ['admin', 1280, false],
    ['admin', 1440, true],
    ['other', 1440, true],
    ['builder', 1200, false],
  ])('%s at %ipx opens: %s', (area, viewportWidth, expected) => {
    expect(
      chatAutoOpen.opensByDefault({
        ...wide,
        railOpen: false,
        area,
        closedIn: [],
        canAnswer: true,
        viewportWidth,
      }),
    ).toBe(expected);
  });
});

describe('chatAutoOpen.areaFor', () => {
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
    expect(chatAutoOpen.areaFor({ pathname, handle })).toBe(expected);
  });
});
