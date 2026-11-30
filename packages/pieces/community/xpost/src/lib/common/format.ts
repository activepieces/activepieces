function post({ row }: { row: PostRow }): FlatPost {
  return {
    id: row.id,
    status: row.status,
    caption: row.caption ?? null,
    scheduled_at: row.scheduledAt ?? null,
    publishes: row.publishes ?? null,
    created_at: row.createdAt ?? null,
    written_by: row.authorType ?? null,
    media_count: Array.isArray(row.mediaIds) ? row.mediaIds.length : 0,
    taken_down: row.offPlatform === true,
    approval_url: row.approval_url ?? null,
  };
}

function delivery({ row, accounts }: { row: DeliveryRow; accounts: AccountLookup }): FlatDelivery {
  const account = row.social_account_id ? accounts.get(row.social_account_id) : undefined;
  return {
    delivery_id: row.id,
    platform: row.platform ?? account?.platform ?? null,
    username: account?.username ?? null,
    status: row.status,
    post_url: row.taken_down_at || row.off_platform ? null : row.platform_post_url ?? null,
    posted_at: row.posted_at ?? null,
    attempts: row.attempts ?? 0,
    error: row.plain_reason ?? row.error ?? null,
    error_code: row.error_code ?? null,
    note: row.note ?? null,
    taken_down_at: row.taken_down_at ?? null,
  };
}

export const xpostFormat = { post, delivery };

export type PostRow = {
  id: string;
  status: string;
  caption?: string | null;
  scheduledAt?: string | null;
  publishes?: string | null;
  createdAt?: string | null;
  authorType?: string | null;
  mediaIds?: string[] | null;
  offPlatform?: boolean;
  approval_url?: string;
};

export type AccountLookup = Map<string, { platform: string; username: string }>;

export type DeliveryRow = {
  id: string;
  social_account_id?: string;
  platform?: string;
  plain_reason?: string | null;
  off_platform?: unknown;
  status: string;
  platform_post_url?: string | null;
  posted_at?: string | null;
  attempts?: number;
  error?: string | null;
  error_code?: string | null;
  note?: string | null;
  taken_down_at?: string | null;
};

export type ReceiptResponse = {
  post_id: string;
  post_status: string;
  approval_url?: string;
  data: DeliveryRow[];
};

export type FlatPost = {
  id: string;
  status: string;
  caption: string | null;
  scheduled_at: string | null;
  publishes: string | null;
  created_at: string | null;
  written_by: string | null;
  media_count: number;
  taken_down: boolean;
  approval_url: string | null;
};

export type FlatDelivery = {
  delivery_id: string;
  platform: string | null;
  username: string | null;
  status: string;
  post_url: string | null;
  posted_at: string | null;
  attempts: number;
  error: string | null;
  error_code: string | null;
  note: string | null;
  taken_down_at: string | null;
};
