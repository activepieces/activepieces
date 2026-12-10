import { CreateTableV2FieldRequest, FieldType } from '@activepieces/shared';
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

function buildCreateFieldRequest({
  type,
  name,
}: {
  type: FieldType;
  name: string;
}): CreateTableV2FieldRequest {
  switch (type) {
    case FieldType.TEXT:
      return { type, name };
    case FieldType.NUMBER:
      return { type, name };
    case FieldType.DATE:
      return { type, name };
    case FieldType.DATETIME:
      return { type, name };
    case FieldType.STATIC_DROPDOWN:
      return { type, name };
  }
}

function sortDirectionLabels(type: FieldType): {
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
    case FieldType.STATIC_DROPDOWN:
      return { asc: t('Sort ascending'), desc: t('Sort descending') };
  }
}

export const tableV2FieldType = {
  sortDirectionLabels,
  findFieldTypeIcon,
  findFieldTypeLabel,
  buildCreateFieldRequest,
  types: [
    FieldType.TEXT,
    FieldType.NUMBER,
    FieldType.DATE,
    FieldType.DATETIME,
    FieldType.STATIC_DROPDOWN,
  ],
};
