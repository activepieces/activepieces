import type { ActionClassification } from '@activepieces/pieces-framework';

import { Badge } from '@/components/ui/badge';

import { ACTION_CLASSIFICATION_BADGES } from '../utils/action-classification';

export function ActionClassificationBadge({
  classification = 'WRITE',
}: {
  classification?: ActionClassification;
}) {
  return (
    <Badge
      variant={classification === 'DESTRUCTIVE' ? 'destructive' : 'secondary'}
      className="shrink-0"
    >
      {ACTION_CLASSIFICATION_BADGES[classification].label()}
    </Badge>
  );
}
