import { expect, Locator } from '@playwright/test';
import { BasePage } from './base';

export class PlatformPieceSelectorPage extends BasePage {
  url = '/platform/pieces/selector';

  async open(): Promise<void> {
    await this.visit();
    await expect(this.page.getByTestId('piece-selector-new-tab')).toBeVisible();
  }

  async pinPiece(piece: PieceToPick): Promise<void> {
    await this.pickPiece({ trigger: this.page.getByTestId('piece-selector-pin-piece'), ...piece });
  }

  async pinFromSearch(displayName: string): Promise<void> {
    const search = this.page.getByTestId('piece-selector-search');
    await search.fill(displayName);
    await this.pieceRow(displayName).getByRole('button', { name: 'Pin', exact: true }).click();
    await expect(this.pinnedRow(displayName), 'A pinned search result offers Unpin').toBeVisible();
    await search.clear();
  }

  async addPieceToSection(piece: PieceToPick): Promise<void> {
    await this.pickPiece({ trigger: this.page.getByTestId('piece-selector-add-piece'), ...piece });
  }

  async addPiecesToEmptyTab(piece: PieceToPick): Promise<void> {
    const addPieces = this.page.getByTestId('piece-selector-add-pieces');
    await addPieces.click();
    await this.choosePiece(piece);
    await expect(addPieces, 'The first piece ends the empty state of the tab').toBeHidden();
  }

  async addTab(name: string): Promise<void> {
    await this.page.getByTestId('piece-selector-new-tab').click();
    const input = this.page.getByTestId('piece-selector-tab-rename').getByRole('textbox', { name: 'Tab name' });
    await input.fill(name);
    await input.press('Enter');
    await expect(this.tab(name)).toHaveAttribute('aria-selected', 'true');
  }

  async addSection(name: string): Promise<void> {
    await this.page.getByTestId('piece-selector-add-section').click();
    const input = this.page.getByTestId('piece-selector-name-input');
    await input.fill(name);
    await input.press('Enter');
    await expect(input).toBeHidden();
  }

  async previewPieceSet(name: string): Promise<void> {
    await this.previewSet().click();
    await this.page.getByRole('option').filter({ hasText: name }).click();
  }

  async save(): Promise<void> {
    const saved = this.page.waitForResponse((response) => response.request().method() === 'POST' && PLATFORM_PATH.test(new URL(response.url()).pathname));
    await this.page.getByRole('button', { name: 'Save', exact: true }).click();
    const response = await saved;
    expect(response.status(), `Saving the piece selector failed: ${await response.text()}`).toBe(200);
  }

  async discard(): Promise<void> {
    await this.page.getByRole('button', { name: 'Discard', exact: true }).click();
  }

  tab(name: string): Locator {
    return this.page.getByTestId('piece-selector-tab').filter({ hasText: name });
  }

  groupHeading(title: string): Locator {
    return this.page.getByTestId('piece-selector-group-heading').filter({ hasText: title });
  }

  pieceRow(displayName: string): Locator {
    return this.page.getByTestId('piece-selector-piece-row').filter({ has: this.page.getByText(displayName, { exact: true }) });
  }

  pinnedRow(displayName: string): Locator {
    return this.pieceRow(displayName).filter({ has: this.page.getByRole('button', { name: 'Unpin', exact: true }) });
  }

  blockedMark(displayName: string): Locator {
    return this.pieceRow(displayName).getByTestId('piece-selector-piece-blocked');
  }

  previewSet(): Locator {
    return this.page.getByTestId('piece-selector-preview-set');
  }

  builderTab(name: string): Locator {
    return this.page.getByRole('tab', { name, exact: true });
  }

  private async pickPiece({ trigger, search, pieceName }: PieceToPick & { trigger: Locator }): Promise<void> {
    await trigger.click();
    const option = await this.choosePiece({ search, pieceName });
    await expect(option, 'The picked piece must show as Added while the picker stays open').toHaveAttribute('aria-disabled', 'true');
    const searchInput = this.page.getByTestId('piece-picker-search');
    await searchInput.press('Escape');
    await expect(searchInput).toBeHidden();
  }

  private async choosePiece({ search, pieceName }: PieceToPick): Promise<Locator> {
    await this.page.getByTestId('piece-picker-search').fill(search);
    const option = this.page.getByTestId(`piece-picker-option-${pieceName}`);
    await option.click();
    return option;
  }
}

const PLATFORM_PATH = /^\/api\/v1\/platforms\/[^/]+$/;

type PieceToPick = { search: string; pieceName: string };
