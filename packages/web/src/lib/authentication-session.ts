import { isNil, tryCatchSync } from '@activepieces/core-utils';
import {
  AuthenticationResponse,
  Principal,
  PrincipalType,
} from '@activepieces/shared';
import dayjs from 'dayjs';
import {
  ActivepiecesClientAuthenticationFailed,
  ActivepiecesClientEventName,
} from 'ee-embed-sdk';
import { jwtDecode } from 'jwt-decode';

import { authenticationApi } from '@/api/authentication-api';
import { queryClient } from '@/app/query-client';

import { ApStorage, isEmbedDocument } from './ap-browser-storage';
import { parentWindow } from './dom-utils';
import { telemetryUtils } from './telemetry-utils';

const tokenKey = 'token';
const projectIdKey = 'projectId';
export const authenticationSession = {
  setProjectId(projectId: string) {
    saveProjectId(projectId);
  },
  subscribe(listener: () => void): () => void {
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  },
  saveResponse(response: AuthenticationResponse, isEmbedding: boolean) {
    if (isEmbedding) {
      ApStorage.setInstanceToSessionStorage();
    }
    ApStorage.getInstance().setItem(tokenKey, response.token);
    saveProjectIdOrClear(response.projectId);
    queryClient.invalidateQueries({ queryKey: ['flags'] });
    window.dispatchEvent(new Event('storage'));
  },
  isJwtExpired(token: string): boolean {
    if (!token) {
      return true;
    }
    try {
      const decoded = jwtDecode(token);
      if (decoded && decoded.exp && dayjs().isAfter(dayjs.unix(decoded.exp))) {
        return true;
      }
      return false;
    } catch (e) {
      return true;
    }
  },
  getToken(): string | null {
    if (ApStorage.isAwaitingEmbedExchange()) {
      return null;
    }
    return ApStorage.getInstance().getItem(tokenKey) ?? null;
  },

  getProjectId(): string | null {
    const token = this.getToken();
    if (isNil(token)) {
      return null;
    }
    const tabProjectId = window.sessionStorage.getItem(tabProjectIdKey());
    if (!isNil(tabProjectId)) {
      return tabProjectId;
    }
    const lastUsedProjectId = ApStorage.getInstance().getItem(projectIdKey);
    if (!isNil(lastUsedProjectId)) {
      window.sessionStorage.setItem(tabProjectIdKey(), lastUsedProjectId);
      return lastUsedProjectId;
    }
    const decodedJwt = getDecodedJwt(token);
    if (
      !isNil(decodedJwt) &&
      'projectId' in decodedJwt &&
      typeof decodedJwt.projectId === 'string'
    ) {
      return decodedJwt.projectId;
    }
    return null;
  },
  getCurrentUserId(): string | null {
    const token = this.getToken();
    if (isNil(token)) {
      return null;
    }
    return getDecodedJwt(token)?.id ?? null;
  },
  appendProjectRoutePrefix(path: string): string {
    const projectId = this.getProjectId();

    if (isNil(projectId)) {
      return path;
    }
    return `/projects/${projectId}${path.startsWith('/') ? path : `/${path}`}`;
  },
  getPlatformId(): string | null {
    const token = this.getToken();
    if (isNil(token)) {
      return null;
    }
    const decodedJwt = getDecodedJwt(token);
    if (!isNil(decodedJwt) && 'platform' in decodedJwt && decodedJwt.platform) {
      return decodedJwt.platform.id;
    }
    return null;
  },
  isOnboarding(): boolean {
    const token = this.getToken();
    if (isNil(token)) {
      return false;
    }
    return getDecodedJwt(token)?.type === PrincipalType.ONBOARDING;
  },
  async switchToPlatform(platformId: string) {
    if (authenticationSession.getPlatformId() === platformId) {
      return;
    }
    const result = await authenticationApi.switchPlatform({
      platformId,
    });
    ApStorage.getInstance().setItem(tokenKey, result.token);
    saveProjectIdOrClear(result.projectId);
    window.location.href = '/';
  },
  switchToProject(projectId: string) {
    if (authenticationSession.getProjectId() === projectId) {
      return;
    }
    saveProjectId(projectId);
    window.dispatchEvent(new Event('storage'));
  },
  isLoggedIn(): boolean {
    const token = this.getToken();
    if (isNil(token)) {
      return false;
    }
    return !this.isJwtExpired(token);
  },
  clearSession() {
    removeProjectId();
    ApStorage.getInstance().removeItem(tokenKey);
    window.dispatchEvent(new Event('storage'));
  },
  logOut() {
    // Navigating the iframe to /sign-in would leave the host app waiting with
    // no signal; tell it instead so it can re-initialize with a fresh JWT.
    if (isEmbedDocument()) {
      const event: ActivepiecesClientAuthenticationFailed = {
        type: ActivepiecesClientEventName.CLIENT_AUTHENTICATION_FAILED,
        data: {},
      };
      parentWindow.postMessage(event, '*');
      return;
    }
    const hadSession = !isNil(this.getToken());
    this.clearSession();
    if (hadSession) {
      telemetryUtils.resetIdentity();
    }
    window.location.href = '/sign-in';
  },
};

function getDecodedJwt(token: string): Principal | null {
  return tryCatchSync(() => jwtDecode<Principal>(token)).data ?? null;
}

function saveProjectIdOrClear(projectId: string | null | undefined): void {
  if (isNil(projectId)) {
    removeProjectId();
    return;
  }
  saveProjectId(projectId);
}

function saveProjectId(projectId: string): void {
  window.sessionStorage.setItem(tabProjectIdKey(), projectId);
  ApStorage.getInstance().setItem(projectIdKey, projectId);
}

function removeProjectId(): void {
  window.sessionStorage.removeItem(tabProjectIdKey());
  ApStorage.getInstance().removeItem(projectIdKey);
}

function tabProjectIdKey(): string {
  return `${projectIdKey}:${authenticationSession.getPlatformId()}:${authenticationSession.getCurrentUserId()}`;
}
