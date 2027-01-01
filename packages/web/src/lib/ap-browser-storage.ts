const EMBED_PATH = '/embed';

export function isEmbedDocument(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const { pathname } = window.location;
  return pathname === EMBED_PATH || pathname.startsWith(`${EMBED_PATH}/`);
}

export class ApStorage {
  private static instance: Storage;
  // The embed document authenticates only through the vendor JWT, which
  // switches storage to sessionStorage once exchanged. Until then anything in
  // localStorage predates this session (a direct sign-in, an old tab) and the
  // server answers it with 401, which logs the iframe out.
  private static awaitingEmbedExchange = isEmbedDocument();
  private constructor(value: Storage) {
    ApStorage.instance = value;
  }
  static getInstance() {
    if (!ApStorage.instance) {
      ApStorage.instance = window.localStorage;
    }
    return ApStorage.instance;
  }
  static isAwaitingEmbedExchange() {
    return ApStorage.awaitingEmbedExchange;
  }
  static setInstanceToSessionStorage() {
    ApStorage.instance = window.sessionStorage;
    ApStorage.awaitingEmbedExchange = false;
  }
}
