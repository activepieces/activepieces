import { FieldType } from '@activepieces/shared';
import { t } from 'i18next';
import {
  CalendarClockIcon,
  CalendarIcon,
  HashIcon,
  ListIcon,
  LucideIcon,
  TextInitialIcon,
} from 'lucide-react';

function findFieldTypeIcon(type: FieldType): LucideIcon {
  switch (type) {
    case FieldType.TEXT:
      return TextInitialIcon;
    case FieldType.NUMBER:
      return HashIcon;
    case FieldType.DATE:
      return CalendarIcon;
    case FieldType.DATETIME:
      return CalendarClockIcon;
    case FieldType.STATIC_DROPDOWN:
      return ListIcon;
  }
}

function findFieldTypeLabel(type: FieldType): string {
  switch (type) {
    case FieldType.TEXT:
      return t('Text');
    case FieldType.NUMBER:
      return t('Number');
    case FieldType.DATE:
      return t('Date');
    case FieldType.DATETIME:
      return t('Date and time');
    case FieldType.STATIC_DROPDOWN:
      return t('Dropdown');
  }
}

function findSortDirectionLabels(type: FieldType): {
  asc: string;
  desc: string;
} {
  switch (type) {
    case FieldType.TEXT:
      return { asc: t('Sort A → Z'), desc: t('Sort Z → A') };
    case FieldType.NUMBER:
      return { asc: t('Sort low → high'), desc: t('Sort high → low') };
    case FieldType.DATE:
    case FieldType.DATETIME:
      return { asc: t('Sort ascending'), desc: t('Sort descending') };
    case FieldType.STATIC_DROPDOWN:
      return { asc: t('Sort first → last'), desc: t('Sort last → first') };
  }
}

export const tableV2FieldType = {
  findSortDirectionLabels,
  findFieldTypeIcon,
  findFieldTypeLabel,
  types: [
    FieldType.TEXT,
    FieldType.NUMBER,
    FieldType.DATE,
    FieldType.DATETIME,
    FieldType.STATIC_DROPDOWN,
  ],
};
