import { expect, Locator, Response } from '@playwright/test';
import { BasePage } from './base';

export class PlatformPiecesPage extends BasePage {
  url = '/platform/pieces';

  async open({ search }: { search: string }): Promise<void> {
    const listed = this.page.waitForResponse(isPiecesList);
    await this.page.goto(`${this.url}?${new URLSearchParams({ name: search })}`);
    expect((await listed).status(), 'Listing the pieces failed').toBe(200);
  }

  async installArchive(archive: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
    await this.page.getByRole('button', { name: 'Install piece', exact: true }).click();
    const dialog = this.page.getByRole('dialog', { name: 'Install a piece' });
    const archiveTab = dialog.getByTestId('install-piece-archive-tab');
    await expect(archiveTab, 'A plan without managePiecesEnabled cannot install an archive').toBeEnabled();
    await archiveTab.click();
    await dialog.getByTestId('install-piece-archive').setInputFiles(archive);
    const installed = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === PIECES_PATH, { timeout: INSTALL_TIMEOUT_MS });
    await dialog.getByRole('button', { name: 'Install', exact: true }).click();
    const response = await installed;
    expect(response.status(), `Installing the archive failed: ${await response.text()}`).toBe(201);
    await expect(dialog).toBeHidden();
  }

  pieceRow(pieceName: string): Locator {
    return this.page.getByRole('row').filter({ has: this.page.getByText(pieceName, { exact: true }) });
  }

  async openPieceSets(): Promise<void> {
    const listed = this.page.waitForResponse(isPieceSetsList, { timeout: LIVE_LIST_TIMEOUT_MS }).catch(() => {
      throw new Error(`The page sent no piece sets request in ${LIVE_LIST_TIMEOUT_MS} ms: a plan without managePiecesEnabled does not list piece sets`);
    });
    await this.page.goto(PIECE_SETS_URL);
    expect((await listed).status(), 'Listing the piece sets failed').toBe(200);
  }

  async createPieceSet(name: string): Promise<SavedPieceSet> {
    await this.page.getByRole('button', { name: 'Add set', exact: true }).click();
    const dialog = this.page.getByRole('dialog', { name: 'Add a set' });
    await dialog.getByTestId('piece-set-name-input').fill(name);
    const created = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === PIECE_SETS_PATH);
    await dialog.getByRole('button', { name: 'Add set', exact: true }).click();
    const response = await created;
    expect(response.status(), `Creating the piece set failed: ${await response.text()}`).toBe(201);
    await expect(dialog).toBeHidden();
    return response.json();
  }

  async openPieceSet({ id }: { id: string }): Promise<void> {
    const loaded = this.page.waitForResponse((response) => response.request().method() === 'GET' && new URL(response.url()).pathname === `${PIECE_SETS_PATH}/${id}`);
    await this.page.goto(`${PIECE_SETS_URL}/${id}`);
    expect((await loaded).status(), 'Reading the piece set failed').toBe(200);
  }

  async searchSetPieces(query: string): Promise<void> {
    await this.page.getByTestId('piece-set-pieces-search').fill(query);
  }

  async openSetTab(tab: 'allowed' | 'limited' | 'blocked'): Promise<void> {
    await this.page.getByTestId(`piece-set-tab-${tab}`).click();
  }

  async blockPiece(displayName: string): Promise<SavedPieceSet> {
    return this.saveAfter(() => this.blockButton(displayName).click());
  }

  async addPiece({ search, pieceName }: { search: string; pieceName: string }): Promise<SavedPieceSet> {
    await this.page.getByTestId('piece-set-add-pieces').click();
    const dialog = this.page.getByTestId('add-pieces-dialog');
    await dialog.getByTestId('add-pieces-search').fill(search);
    await dialog.getByTestId(`add-pieces-row-${pieceName}`).getByRole('checkbox').click();
    const saved = await this.saveAfter(() => dialog.getByTestId('add-pieces-submit').click());
    await expect(dialog).toBeHidden();
    return saved;
  }

  async assignProject(projectId: string): Promise<void> {
    await this.page.getByTestId('piece-set-projects-button').click();
    const sheet = this.page.getByTestId('piece-set-projects-sheet');
    await sheet.getByTestId(`piece-set-project-${projectId}`).getByRole('checkbox').click();
    const assigned = this.page.waitForResponse((response) => response.request().method() === 'POST' && ASSIGN_PATH.test(new URL(response.url()).pathname));
    await sheet.getByTestId('piece-set-projects-save').click();
    const response = await assigned;
    expect(response.status(), `Assigning the project failed: ${await response.text()}`).toBe(204);
    await expect(sheet).toBeHidden();
  }

  async editEmbedKey(key: string): Promise<SavedPieceSet> {
    await this.embedKey().click();
    const input = this.embedKey().getByRole('textbox', { name: 'Embed key' });
    await input.fill(key);
    return this.saveAfter(() => input.press('Enter'));
  }

  embedKey(): Locator {
    return this.page.getByTestId('piece-set-embed-key');
  }

  blockButton(displayName: string): Locator {
    return this.page.getByRole('button', { name: `Block ${displayName}`, exact: true });
  }

  unblockButton(displayName: string): Locator {
    return this.page.getByRole('button', { name: `Unblock ${displayName}`, exact: true });
  }

  pieceSetPieceRow(displayName: string): Locator {
    return this.page.getByTestId('piece-set-piece-row').filter({ has: this.page.getByText(displayName, { exact: true }) });
  }

  private async saveAfter(action: () => Promise<void>): Promise<SavedPieceSet> {
    const saved = this.page.waitForResponse((response) => response.request().method() === 'POST' && PIECE_SET_PATH.test(new URL(response.url()).pathname));
    await action();
    const response = await saved;
    expect(response.status(), `Saving the piece set failed: ${await response.text()}`).toBe(200);
    return response.json();
  }
}

function isPiecesList(response: Response): boolean {
  return response.request().method() === 'GET' && new URL(response.url()).pathname === PIECES_PATH;
}

function isPieceSetsList(response: Response): boolean {
  return response.request().method() === 'GET' && new URL(response.url()).pathname === PIECE_SETS_PATH;
}

const PIECES_PATH = '/api/v1/pieces';
const PIECE_SETS_PATH = '/api/v1/piece-sets';
const PIECE_SET_PATH = /^\/api\/v1\/piece-sets\/[^/]+$/;
const ASSIGN_PATH = /^\/api\/v1\/piece-sets\/[^/]+\/projects$/;
const PIECE_SETS_URL = '/platform/pieces/piece-sets';
const INSTALL_TIMEOUT_MS = 90_000;
const LIVE_LIST_TIMEOUT_MS = 15_000;

type SavedPieceSet = { id: string; name: string; key: string | null; config: { pieces: { mode: string; exceptions: string[] } } };
