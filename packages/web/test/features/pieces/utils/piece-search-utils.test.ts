import { ActionBase } from '@activepieces/pieces-framework';
import {
  AI_PIECE_NAME,
  ApEnvironment,
  FlowActionType,
  FlowTriggerType,
  PackageType,
  PieceCategory,
  PieceSelectorTabConfig,
  PieceType,
} from '@activepieces/shared';
import { describe, expect, it, vi } from 'vitest';

import { PieceSelectorTabType } from '@/features/pieces/stores/piece-selector-tabs-provider';
import {
  CategorizedStepMetadataWithSuggestions,
  PieceStepMetadataWithSuggestions,
  PrimitiveStepMetadata,
  StepMetadataWithSuggestions,
} from '@/features/pieces/types';
import { pieceSearchUtils } from '@/features/pieces/utils/piece-search-utils';

vi.mock('i18next', () => ({
  default: { language: 'en-US' },
  t: (key: string) => key,
}));

describe('pieceSearchUtils.getTabCategories', () => {
  it('explore in development lists every piece as popular', () => {
    expect(
      group({
        tab: PieceSelectorTabType.EXPLORE,
        environment: ApEnvironment.DEVELOPMENT,
      }),
    ).toEqual([{ title: 'Popular', metadata: ACTION_PIECES }]);
  });

  it('explore puts pinned pieces first, then the steps at fixed positions among the highlighted pieces', () => {
    expect(
      names(
        group({
          tab: PieceSelectorTabType.EXPLORE,
          pinnedPieceNames: [GMAIL.pieceName],
        }),
      ),
    ).toEqual([
      { title: 'Popular', metadata: ['Slack', 'OpenAI'] },
      {
        title: 'Highlights',
        metadata: [
          'Gmail',
          'Router',
          'AI Router',
          'AI',
          'Code',
          'HTTP',
          'Loop',
          'Batches',
          'Webhook',
        ],
      },
    ]);
  });

  it('explore for a trigger highlights the trigger pieces', () => {
    expect(
      names(
        group({
          tab: PieceSelectorTabType.EXPLORE,
          type: 'trigger',
          pieces: [SLACK, SCHEDULE, WEBHOOK],
        }),
      ),
    ).toEqual([
      { title: 'Popular', metadata: ['Slack'] },
      { title: 'Highlights', metadata: ['Webhook', 'Schedule'] },
    ]);
  });

  it('apps shows pinned pieces, popular apps, then the other apps', () => {
    expect(
      names(
        group({
          tab: PieceSelectorTabType.APPS,
          pinnedPieceNames: [TRELLO.pieceName],
        }),
      ),
    ).toEqual([
      { title: 'Highlights', metadata: ['Trello'] },
      { title: 'Popular', metadata: ['Slack', 'Gmail'] },
      { title: 'Apps', metadata: ['Asana'] },
    ]);
  });

  it('apps has no highlights when nothing is pinned', () => {
    expect(
      names(group({ tab: PieceSelectorTabType.APPS })).map(
        (category) => category.title,
      ),
    ).toEqual(['Popular', 'Apps']);
  });

  it('utility splits utility steps from flow controllers', () => {
    expect(names(group({ tab: PieceSelectorTabType.UTILITY }))).toEqual([
      { title: 'Utility', metadata: ['Code', 'Webhook', 'HTTP'] },
      {
        title: 'Flow Controller',
        metadata: ['Router', 'AI Router', 'Loop', 'Batches'],
      },
    ]);
  });

  it('ai and agents recommends the universal AI pieces', () => {
    expect(names(group({ tab: PieceSelectorTabType.AI_AND_AGENTS }))).toEqual([
      { title: 'Recommended', metadata: ['AI'] },
      { title: 'Others', metadata: ['OpenAI'] },
    ]);
  });

  it('approvals lists the approval pieces in a fixed order with only their approval actions', () => {
    const slack = {
      ...SLACK,
      suggestedActions: [
        action('send_message_to_a_channel'),
        action('request_approval_message'),
      ],
    };
    const gmail = {
      ...GMAIL,
      suggestedActions: [action('request_approval_in_mail')],
    };
    const categories = group({
      tab: PieceSelectorTabType.APPROVALS,
      pieces: [gmail, slack, OPENAI],
    });
    expect(
      categories.map((category) => ({
        title: category.title,
        metadata: category.metadata.map((step) => ({
          displayName: step.displayName,
          actions:
            'suggestedActions' in step
              ? (step.suggestedActions ?? []).map(({ name }) => name)
              : [],
        })),
      })),
    ).toEqual([
      {
        title: 'Approvals',
        metadata: [
          { displayName: 'Slack', actions: ['request_approval_message'] },
          { displayName: 'Gmail', actions: ['request_approval_in_mail'] },
        ],
      },
    ]);
  });

  it('approvals has no categories when no approval piece has an approval action', () => {
    expect(group({ tab: PieceSelectorTabType.APPROVALS })).toEqual([]);
  });

  it('a custom tab lists its pieces, then each section that has a piece', () => {
    expect(
      names(
        group({
          tab: PieceSelectorTabType.CUSTOM,
          customTab: {
            id: 'sales',
            kind: 'CUSTOM',
            hidden: false,
            title: 'Sales',
            pieceNames: [GMAIL.pieceName, SLACK.pieceName],
            sections: [
              { id: 'tasks', title: 'Tasks', pieceNames: [ASANA.pieceName] },
              {
                id: 'missing',
                title: 'Missing',
                pieceNames: ['@activepieces/piece-missing'],
              },
            ],
          },
        }),
      ),
    ).toEqual([
      { title: 'Sales', metadata: ['Gmail', 'Slack'] },
      { title: 'Tasks', metadata: ['Asana'] },
    ]);
  });

  it('a custom tab that is not found has no categories', () => {
    expect(group({ tab: PieceSelectorTabType.CUSTOM })).toEqual([]);
  });

  it('search lists all pieces in one category, or none when nothing matches', () => {
    expect(group({ tab: PieceSelectorTabType.NONE })).toEqual([
      { title: 'All', metadata: ACTION_PIECES },
    ]);
    expect(group({ tab: PieceSelectorTabType.NONE, pieces: [] })).toEqual([]);
  });
});

function group({
  tab,
  pieces = ACTION_PIECES,
  customTab = null,
  pinnedPieceNames = [],
  type = 'action',
  environment = ApEnvironment.PRODUCTION,
}: {
  tab: PieceSelectorTabType;
  pieces?: StepMetadataWithSuggestions[];
  customTab?: PieceSelectorTabConfig | null;
  pinnedPieceNames?: string[];
  type?: 'action' | 'trigger';
  environment?: ApEnvironment;
}) {
  return pieceSearchUtils.getTabCategories({
    pieces,
    tab,
    customTab,
    pinnedPieceNames,
    type,
    environment,
  });
}

function action(name: string): ActionBase {
  return {
    name,
    displayName: name,
    description: '',
    props: {},
    requireAuth: true,
  };
}

function names(categories: CategorizedStepMetadataWithSuggestions[]) {
  return categories.map((category) => ({
    title: category.title,
    metadata: category.metadata.map((step) => step.displayName),
  }));
}

function piece({
  pieceName,
  displayName,
  categories = [],
  type = FlowActionType.PIECE,
}: {
  pieceName: string;
  displayName: string;
  categories?: PieceCategory[];
  type?: FlowActionType.PIECE | FlowTriggerType.PIECE;
}): PieceStepMetadataWithSuggestions {
  return {
    type,
    pieceName,
    displayName,
    categories,
    pieceVersion: '0.1.0',
    logoUrl: '',
    description: '',
    packageType: PackageType.REGISTRY,
    pieceType: PieceType.OFFICIAL,
    auth: undefined,
  };
}

function primitive({
  type,
  displayName,
}: {
  type: PrimitiveStepMetadata['type'];
  displayName: string;
}): PrimitiveStepMetadata {
  return { type, displayName, logoUrl: '', description: '' };
}

const SLACK = piece({
  pieceName: '@activepieces/piece-slack',
  displayName: 'Slack',
  categories: [PieceCategory.COMMUNICATION],
});
const GMAIL = piece({
  pieceName: '@activepieces/piece-gmail',
  displayName: 'Gmail',
  categories: [PieceCategory.COMMUNICATION],
});
const OPENAI = piece({
  pieceName: '@activepieces/piece-openai',
  displayName: 'OpenAI',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE],
});
const AI = piece({
  pieceName: AI_PIECE_NAME,
  displayName: 'AI',
  categories: [PieceCategory.UNIVERSAL_AI],
});
const TRELLO = piece({
  pieceName: '@activepieces/piece-trello',
  displayName: 'Trello',
  categories: [PieceCategory.PRODUCTIVITY],
});
const ASANA = piece({
  pieceName: '@activepieces/piece-asana',
  displayName: 'Asana',
  categories: [PieceCategory.PRODUCTIVITY],
});
const HTTP = piece({
  pieceName: '@activepieces/piece-http',
  displayName: 'HTTP',
  categories: [PieceCategory.CORE],
});
const WEBHOOK = piece({
  pieceName: '@activepieces/piece-webhook',
  displayName: 'Webhook',
  categories: [PieceCategory.CORE],
});
const SCHEDULE = piece({
  pieceName: '@activepieces/piece-schedule',
  displayName: 'Schedule',
  categories: [PieceCategory.CORE],
  type: FlowTriggerType.PIECE,
});

const ACTION_PIECES: StepMetadataWithSuggestions[] = [
  primitive({ type: FlowActionType.CODE, displayName: 'Code' }),
  primitive({ type: FlowActionType.ROUTER, displayName: 'Router' }),
  primitive({ type: FlowActionType.AI_ROUTER, displayName: 'AI Router' }),
  primitive({ type: FlowActionType.LOOP_ON_ITEMS, displayName: 'Loop' }),
  primitive({
    type: FlowActionType.PROCESS_IN_BATCHES,
    displayName: 'Batches',
  }),
  TRELLO,
  OPENAI,
  WEBHOOK,
  GMAIL,
  ASANA,
  AI,
  SLACK,
  HTTP,
];
