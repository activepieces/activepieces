import { SendyAuthType } from './auth';
import { sendyApi } from './api';

export async function buildListDropdown(auth: SendyAuthType | undefined) {
  if (!auth) {
    return {
      options: [],
      disabled: true,
      placeholder: 'Please connect your account first',
    };
  }
  const response = await sendyApi.getLists({
    auth,
    data: { include_hidden: 'yes' },
  });
  const options = response.data.filter(isListRecord).map((list) => ({
    label: String(list.name),
    value: String(list.id),
  }));
  if (options.length === 0 && !response.success) {
    return {
      options: [],
      disabled: true,
      placeholder: toPlaceholder(String(response.text)),
    };
  }
  return { options };
}

function toPlaceholder(text: string) {
  return text.length > 100 ? 'Could not load lists. Check the connection.' : text;
}

function isListRecord(record: unknown): record is ListRecord {
  return (
    typeof record === 'object' &&
    record !== null &&
    'id' in record &&
    'name' in record
  );
}

type ListRecord = { id: unknown; name: unknown };
