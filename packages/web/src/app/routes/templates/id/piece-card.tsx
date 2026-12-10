import { PieceIconWithPieceName, piecesHooks } from '@/features/pieces';
import { formatUtils } from '@/lib/format-utils';

export const PieceCard = ({ pieceName }: PieceCardProps) => {
  const { summary } = piecesHooks.usePieceSummary({ name: pieceName });

  return (
    <li className="flex min-h-11 items-center gap-3 py-2">
      <PieceIconWithPieceName pieceName={pieceName} size="sm" />
      <span className="min-w-0 truncate text-sm text-gray-12">
        {summary?.displayName ||
          formatUtils.convertEnumToHumanReadable(pieceName)}
      </span>
    </li>
  );
};

type PieceCardProps = {
  pieceName: string;
};
