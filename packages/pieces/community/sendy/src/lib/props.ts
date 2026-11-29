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
  return {
    options: response.data.filter(isListRecord).map((list) => ({
      label: String(list.name),
      value: String(list.id),
    })),
  };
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
