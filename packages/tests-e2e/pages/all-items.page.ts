import { expect, Locator, Response } from '@playwright/test';
import { BasePage } from './base';

export class AllItemsPage extends BasePage {
  url = FLOWS_URL;

  async visitFlows(): Promise<void> {
    await this.page.goto(FLOWS_URL);
  }

  async visitTables(): Promise<void> {
    await this.page.goto(TABLES_URL);
  }

  sidebarLink(label: SidebarLabel): Locator {
    return this.page.getByRole('link', { name: label, exact: true });
  }

  async openFromSidebar(label: SidebarLabel): Promise<void> {
    await this.sidebarLink(label).click();
  }

  async expectSidebarLinkActive(label: SidebarLabel): Promise<void> {
    await expect(this.sidebarLink(label)).toHaveAttribute('aria-current', 'page');
  }

  async expectFlowsPage(): Promise<void> {
    await expect(this.page).toHaveURL((url) => url.pathname === FLOWS_URL);
    await expect(this.page.getByRole('heading', { level: 2, name: 'Your workflows', exact: true })).toBeVisible();
    await expect(this.page.getByTestId('all-items-tab-all')).toBeVisible();
  }

  async expectTablesPage(): Promise<void> {
    await expect(this.page).toHaveURL((url) => url.pathname === TABLES_URL);
    await expect(this.page.getByRole('heading', { level: 2, name: 'Your tables', exact: true })).toBeVisible();
    await expect(this.page.getByTestId('all-items-tab-all')).toBeHidden();
  }

  searchInput(): Locator {
    return this.page.getByTestId('all-items-search');
  }

  async search(term: string): Promise<void> {
    await this.searchInput().fill(term);
  }

  table(): Locator {
    return this.page.getByTestId('all-items-table');
  }

  empty(): Locator {
    return this.page.getByTestId('all-items-empty');
  }

  count(): Locator {
    return this.page.getByTestId('all-items-count');
  }

  row(name: string): Locator {
    return this.page.getByTestId('all-items-row').filter({ has: this.page.getByRole('button', { name: exactName(name) }) });
  }

  rowsMatching(prefix: string): Locator {
    return this.page.getByTestId('all-items-row').filter({ has: this.page.getByRole('button', { name: new RegExp(escapeRegex(prefix)) }) });
  }

  card(name: string): Locator {
    return this.page.getByTestId('all-items-card').and(this.page.getByRole('button', { name: `Open ${name}`, exact: true }));
  }

  cardsMatching(prefix: string): Locator {
    return this.page.getByTestId('all-items-card').and(this.page.getByRole('button', { name: new RegExp(`^Open (?:E2E )?${escapeRegex(prefix)}`) }));
  }

  projectFilter(): Locator {
    return this.page.getByTestId('all-items-project-filter');
  }

  async filterByProject(label: string): Promise<void> {
    await this.projectFilter().getByRole('combobox').click();
    await this.page.getByRole('option', { name: label, exact: true }).click();
    await expect(this.projectFilter().getByRole('combobox')).toHaveText(label);
  }

  async sortBy(label: string): Promise<void> {
    const trigger = this.page.getByTestId('all-items-sort');
    await trigger.click();
    await this.page.getByRole('menuitemradio', { name: label, exact: true }).click();
    await expect(trigger).toHaveText(label);
  }

  viewButton(view: View): Locator {
    return this.page.getByTestId(`all-items-view-${view}`);
  }

  async switchView(view: View): Promise<void> {
    await this.viewButton(view).click();
    await expect(this.viewButton(view)).toHaveAttribute('aria-pressed', 'true');
  }

  tab(tab: Tab): Locator {
    return this.page.getByTestId(`all-items-tab-${tab}`);
  }

  async selectTab(tab: Tab): Promise<void> {
    await this.tab(tab).click();
    await expect(this.tab(tab)).toHaveAttribute('aria-pressed', 'true');
  }

  async expectTabCounts({ all, on, drafts }: { all: number; on: number; drafts: number }): Promise<void> {
    await expect(this.tab('all')).toHaveText(new RegExp(`^All\\s*${all}$`));
    await expect(this.tab('on')).toHaveText(new RegExp(`^On\\s*${on}$`));
    await expect(this.tab('drafts')).toHaveText(new RegExp(`^Drafts\\s*${drafts}$`));
  }

  async nextPage(): Promise<void> {
    await this.page.getByTestId('automations-next-page').click();
  }

  async previousPage(): Promise<void> {
    await this.page.getByRole('button', { name: 'Previous', exact: true }).click();
  }

  async openRow(name: string): Promise<void> {
    await this.row(name).getByRole('button', { name: exactName(name) }).click();
  }

  async openCard(name: string): Promise<void> {
    await this.card(name).click();
  }

  projectSection(projectName: string): Locator {
    return this.page.getByRole('heading', { level: 3, name: new RegExp(`^${escapeRegex(projectName)}\\s*\\d+$`) });
  }

  async expectTableEditorOpen({ projectId, tableId, name }: { projectId: string; tableId: string; name: string }): Promise<void> {
    await expect(this.page).toHaveURL(new RegExp(`/projects/${projectId}/tables/${tableId}`));
    await expect(this.page.getByRole('navigation', { name: 'breadcrumb' }).getByText(name, { exact: true })).toBeVisible();
  }

  flowSwitch(name: string): Locator {
    return this.row(name).getByTestId('flow-status-switch');
  }

  async toggleFlow(name: string): Promise<void> {
    const updated = this.page.waitForResponse(isItemUpdate);
    await this.flowSwitch(name).click();
    await expectOk({ response: await updated, action: 'Changing the flow status' });
  }

  starButton({ name, favorite }: { name: string; favorite: boolean }): Locator {
    return this.row(name).getByRole('button', { name: favorite ? 'Remove from favorites' : 'Add to favorites' });
  }

  async addToFavorites(name: string): Promise<void> {
    await this.starButton({ name, favorite: false }).click();
    await expect(this.starButton({ name, favorite: true })).toBeVisible();
  }

  async removeFromFavorites(name: string): Promise<void> {
    await this.starButton({ name, favorite: true }).click();
    await expect(this.starButton({ name, favorite: false })).toBeVisible();
  }

  async expectRowOrder(patterns: string[]): Promise<void> {
    await expect(this.page.getByTestId('all-items-row')).toHaveText(patterns.map((pattern) => new RegExp(`^${escapeRegex(pattern)}`)));
  }

  async renameItem({ from, to }: { from: string; to: string }): Promise<void> {
    await this.openRowMenu(from);
    await this.submitRename(to);
  }

  async renameCard({ from, to }: { from: string; to: string }): Promise<void> {
    await this.card(from).hover();
    await this.page.getByTestId('all-items-card-shell').filter({ has: this.card(from) }).getByRole('button', { name: 'Actions', exact: true }).click();
    await this.submitRename(to);
  }

  private async submitRename(to: string): Promise<void> {
    await this.page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
    const dialog = this.page.getByRole('dialog', { name: 'Rename', exact: true });
    await dialog.getByRole('textbox').fill(to);
    const updated = this.page.waitForResponse(isItemUpdate);
    await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
    await expectOk({ response: await updated, action: 'Renaming' });
    await expect(dialog).toBeHidden();
  }

  async duplicateFlow({ name, onCreated }: { name: string; onCreated: (flowId: string) => void }): Promise<string> {
    await this.openRowMenu(name);
    const created = this.page.waitForResponse(isFlowCreate);
    const opened = this.page.context().waitForEvent('page');
    await this.page.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();
    const [response, copyWindow] = await Promise.all([created, opened]);
    await expectOk({ response, action: 'Duplicating the flow' });
    const copy: { id: string } = await response.json();
    onCreated(copy.id);
    await expect(copyWindow).toHaveURL(new RegExp(`/flows/${copy.id}`));
    await copyWindow.close();
    return copy.id;
  }

  async moveItemTo({ name, folderName }: { name: string; folderName: string }): Promise<void> {
    await this.openRowMenu(name);
    await this.page.getByRole('menuitem', { name: 'Move To', exact: true }).click();
    const dialog = this.page.getByRole('dialog', { name: 'Move to Folder', exact: true });
    await dialog.getByRole('combobox').click();
    await this.page.getByRole('option', { name: folderName, exact: true }).click();
    const updated = this.page.waitForResponse(isItemUpdate);
    await dialog.getByRole('button', { name: 'Move', exact: true }).click();
    await expectOk({ response: await updated, action: 'Moving' });
    await expect(dialog).toBeHidden();
  }

  async deleteItem(name: string): Promise<void> {
    await this.openRowMenu(name);
    await this.page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
    const dialog = this.page.getByRole('dialog', { name: `Delete ${name}`, exact: true });
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(dialog).toBeHidden();
  }

  async selectRows(names: string[]): Promise<void> {
    for (const name of names) {
      await this.row(name).getByRole('checkbox').click();
    }
  }

  selectionBar(): Locator {
    return this.page.getByTestId('automations-selection-bar');
  }

  async deleteSelected(): Promise<void> {
    await this.selectionBar().getByRole('button', { name: 'Delete', exact: true }).click();
    const dialog = this.page.getByRole('dialog', { name: 'Delete Selected Items', exact: true });
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(dialog).toBeHidden();
  }

  async openRowMenuFor(name: string): Promise<void> {
    await this.openRowMenu(name);
  }

  menuItems(): Locator {
    return this.page.getByRole('menuitem');
  }

  newFlowButton(): Locator {
    return this.page.getByTestId('all-items-new-flow');
  }

  async createFlowIn({ projectName, onCreated }: { projectName: string; onCreated: (flowId: string) => void }): Promise<string> {
    const created = this.page.waitForResponse(isFlowCreate);
    await this.page.getByRole('menuitem', { name: projectName, exact: true }).click();
    const response = await created;
    await expectOk({ response, action: 'Creating the flow' });
    const flow: { id: string } = await response.json();
    onCreated(flow.id);
    return flow.id;
  }

  private async openRowMenu(name: string): Promise<void> {
    await this.row(name).getByRole('button', { name: 'Actions', exact: true }).click();
  }
}

function exactName(text: string): RegExp {
  return new RegExp(`^${escapeRegex(text)}$`);
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isItemUpdate(response: Response): boolean {
  return response.request().method() === 'POST' && ITEM_UPDATE_PATH.test(new URL(response.url()).pathname);
}

function isFlowCreate(response: Response): boolean {
  return response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/flows';
}

async function expectOk({ response, action }: { response: Response; action: string }): Promise<void> {
  expect(response.ok(), `${action} failed with ${response.status()}: ${await response.text()}`).toBe(true);
}

const FLOWS_URL = '/all/flows';
const TABLES_URL = '/all/tables';
const ITEM_UPDATE_PATH = /^\/api\/v1\/(flows|tables)\/[^/]+$/;

export type View = 'table' | 'cards';
export type Tab = 'all' | 'on' | 'drafts';
export type SidebarLabel = 'Workflows' | 'Tables';
