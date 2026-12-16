import { expect } from '@playwright/test';
import { BuilderPage, slotSelector } from './builder.page';

export class PieceSelectorPage extends BuilderPage {
  async openAfter(stepName: string) {
    await this.fitToView();
    await this.page.locator(slotSelector({ testId: 'add-action-button', slot: { parent: stepName, location: 'AFTER' } })).click();
    await expect(this.searchInput()).toBeVisible();
  }

  async openReplace(stepName: string) {
    await this.clickStepMenuItem({ stepName, item: 'Replace' });
    await expect(this.searchInput()).toBeVisible();
  }

  async search(query: string) {
    await this.searchInput().fill(query);
  }

  async openTab(key: string) {
    await this.tab(key).click();
  }

  async openExplorePiece(displayName: string) {
    await this.page.getByTestId(`piece-selector-explore-${displayName}`).click();
  }

  async pick(displayName: string) {
    await this.item(displayName).click();
    await expect(this.searchInput()).toBeHidden();
  }

  async answerNoAiProviders() {
    await this.page.route(
      (url) => url.pathname === AI_PROVIDERS,
      async (route) => {
        if (route.request().method() !== 'GET') {
          await route.fallback();
          return;
        }
        await route.fulfill({ json: [] });
      },
    );
  }

  waitForAiProviders() {
    return this.page.waitForResponse((response) => new URL(response.url()).pathname === AI_PROVIDERS);
  }

  waitForAiPiece() {
    return this.page.waitForResponse((response) => new URL(response.url()).pathname === AI_PIECE);
  }

  item(displayName: string) {
    return this.page.getByTestId(`action-or-trigger-${displayName}`);
  }

  tab(key: string) {
    return this.page.getByTestId(`piece-selector-tab-${key}`);
  }

  noResults() {
    return this.page.getByTestId('pieces-selector-no-results');
  }

  searchInput() {
    return this.page.getByTestId('pieces-search-input');
  }
}

const AI_PROVIDERS = '/api/v1/ai-providers';
const AI_PIECE = '/api/v1/pieces/@activepieces/piece-ai';
