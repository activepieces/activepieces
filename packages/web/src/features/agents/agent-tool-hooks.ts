import {
  PieceAudienceFilter,
  ToolCallType,
  type ToolCallContentBlock,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { localeUtils } from '@/lib/locale-utils';

import { piecesApi } from '../pieces/api/pieces-api';

type ToolMetadata = {
  displayName?: string | null;
  logoUrl?: string | null;
  iconType?: 'knowledge-base' | null;
};

export const agentToolHooks = {
  useToolMetadata(contentBlock: ToolCallContentBlock) {
    const { i18n } = useTranslation();
    const locale = localeUtils.activeLocale(i18n);
    return useQuery<ToolMetadata, Error>({
      queryKey: [
        'mcp-tool-metadata',
        contentBlock.toolName,
        contentBlock.toolCallType,
        locale,
      ],
      queryFn: async () => {
        switch (contentBlock.toolCallType) {
          case ToolCallType.PIECE: {
            const piece = await piecesApi.get({
              name: contentBlock.pieceName,
              version: contentBlock.pieceVersion,
              locale,
              audience: PieceAudienceFilter.ALL,
            });
            const actionMetadata = piece.actions[contentBlock.actionName];
            return {
              displayName:
                actionMetadata?.displayName ?? contentBlock.actionName,
              logoUrl: piece.logoUrl,
            };
          }
          case ToolCallType.FLOW:
            return {
              displayName: contentBlock.displayName,
              logoUrl: null,
            };
          case ToolCallType.KNOWLEDGE_BASE:
            return {
              displayName: contentBlock.displayName ?? contentBlock.toolName,
              logoUrl: null,
              iconType: 'knowledge-base',
            };
          case ToolCallType.MCP:
          case ToolCallType.UNKNOWN:
            return {
              displayName: contentBlock.displayName ?? contentBlock.toolName,
              logoUrl: null,
            };
          default:
            return { displayName: null, logoUrl: null };
        }
      },
    });
  },
};
