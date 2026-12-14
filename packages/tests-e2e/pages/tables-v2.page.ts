import { expect, Locator, Response } from '@playwright/test';
import { e2eApi } from '../fixtures/api';
import { BasePage } from './base';

export class TablesV2Page extends BasePage {
  url = '/tables-v2';

  async open({ tableExternalId }: { tableExternalId: string }): Promise<Response> {
    const listed = this.page.waitForResponse(isRecordsList);
    await this.page.goto(`${this.url}/${tableExternalId}`);
    return listed;
  }

  async createTableFromAutomations({ onCreated }: { onCreated: (tableExternalId: string) => void }): Promise<string> {
    await this.page.goto(`/automations?search=${encodeURIComponent(e2eApi.uniqueName('table'))}`);
    await this.page.getByRole('button', { name: 'Create New' }).click();
    const created = this.page.waitForResponse(isTableCreate);
    const listed = this.page.waitForResponse(isRecordsList);
    await this.page.getByRole('menuitem', { name: 'New Table' }).click();
    const { externalId }: { externalId: string } = await (await created).json();
    onCreated(externalId);
    await this.page.waitForURL(new RegExp(`/tables-v2/${externalId}`));
    await listed;
    return externalId;
  }

  async addField({ name, type }: { name: string; type: string }): Promise<string> {
    await this.page.getByTestId('table-v2-add-field-button').click();
    const popover = this.page.getByTestId('table-v2-new-field-popover');
    await popover.getByTestId('table-v2-new-field-name-input').fill(name);
    const created = this.page.waitForResponse(isFieldCreate);
    await popover.getByTestId(`table-v2-new-field-type-${type}`).click();
    const { externalId }: { externalId: string } = await (await created).json();
    await expect(this.page.getByRole('columnheader', { name })).toBeVisible();
    return externalId;
  }

  async addRecord(): Promise<string> {
    const inserted = this.page.waitForResponse(isRecordsInsert);
    await this.page.getByTestId('data-grid-add-row').click();
    const { records }: { records: { id: string }[] } = await (await inserted).json();
    await this.page.keyboard.press('Escape');
    return records[0].id;
  }

  async editDateCell({ at, date }: { at: CellRef; date: string }): Promise<Response> {
    await this.cell(at).dblclick();
    await this.page.getByRole('textbox', { name: 'Date', exact: true }).fill(date);
    const saved = this.page.waitForResponse(isRecordsUpdate);
    await this.page.keyboard.press('Enter');
    await expect(this.cell(at)).not.toHaveAttribute('data-editing');
    return saved;
  }

  async createOption({ at, option }: { at: CellRef; option: string }): Promise<Response> {
    await this.cell(at).dblclick();
    await this.page.getByTestId('table-v2-option-search').fill(option);
    const saved = this.page.waitForResponse(isRecordsUpdate);
    await this.page.getByTestId('table-v2-create-option').click();
    await expect(this.cell(at)).not.toHaveAttribute('data-editing');
    return saved;
  }

  async filterByOption({ fieldName, option }: { fieldName: string; option: string }): Promise<Response> {
    await this.page.getByTestId('table-v2-filter-button').click();
    await this.page.getByRole('option', { name: fieldName }).click();
    const listed = this.page.waitForResponse(isFilteredRecordsList);
    await this.page.getByRole('option', { name: option }).click();
    await this.page.keyboard.press('Escape');
    return listed;
  }

  recordRows(): Locator {
    return this.rows().filter({ has: this.page.getByTestId('table-v2-select-record') });
  }

  async reload(): Promise<Response> {
    const listed = this.page.waitForResponse(isRecordsList);
    await this.page.reload();
    return listed;
  }

  cell({ recordId, fieldId }: CellRef): Locator {
    return this.page.getByTestId(`data-grid-cell-${recordId}-${fieldId}`);
  }

  saveStatus(): Locator {
    return this.page.getByTestId('table-v2-save-status');
  }

  async holdRecordSaves(): Promise<() => Promise<void>> {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await this.page.route(isRecordsUpdateUrl, async (route) => {
      await released;
      await route.continue();
    });
    return async () => {
      release();
      await this.page.unrouteAll({ behavior: 'wait' });
    };
  }

  async paste({ at, text }: { at: CellRef; text: string }): Promise<Response> {
    await this.page.evaluate((clipboardText) => navigator.clipboard.writeText(clipboardText), text);
    await this.cell(at).click();
    await this.page.keyboard.press('Escape');
    const saved = this.page.waitForResponse(isRecordsUpdate);
    await this.page.keyboard.press('ControlOrMeta+v');
    return saved;
  }

  async clearRange({ from, to }: { from: CellRef; to: CellRef }): Promise<Response> {
    await this.cell(from).click();
    await this.cell(to).click({ modifiers: ['Shift'] });
    const saved = this.page.waitForResponse(isRecordsUpdate);
    await this.page.keyboard.press('Delete');
    return saved;
  }

  async undo(): Promise<Response> {
    const saved = this.page.waitForResponse(isRecordsUpdate);
    await this.page.keyboard.press('ControlOrMeta+z');
    return saved;
  }

  async undoUntil({ isResponse }: { isResponse: (response: Response) => boolean }): Promise<Response> {
    const answered = this.page.waitForResponse(isResponse);
    await this.page.keyboard.press('ControlOrMeta+z');
    return answered;
  }

  async editCell({ at, text }: { at: CellRef; text: string }): Promise<Response> {
    await this.cell(at).dblclick();
    await this.page.keyboard.press('ControlOrMeta+a');
    await this.page.keyboard.type(text);
    const saved = this.page.waitForResponse(isRecordsUpdate);
    await this.page.keyboard.press('Enter');
    await this.page.keyboard.press('Escape');
    await expect(this.cell(at)).not.toHaveAttribute('data-editing');
    return saved;
  }

  async sortBy({ fieldName }: { fieldName: string }): Promise<Response> {
    const listed = this.page.waitForResponse(isRecordsList);
    await expect(async () => {
      await this.page.getByTestId('table-v2-sort-button').click();
      await this.page.getByRole('option', { name: fieldName }).click({ timeout: 1000 });
    }).toPass({ timeout: 10000 });
    await this.page.keyboard.press('Escape');
    return listed;
  }

  async deleteField({ fieldName }: { fieldName: string }): Promise<Response> {
    await this.page.getByRole('columnheader', { name: fieldName }).click();
    await this.page.getByRole('menuitem', { name: 'Delete field' }).click();
    const deleted = this.page.waitForResponse(isFieldDelete);
    await this.page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    return deleted;
  }

  async deleteRecord({ recordId }: { recordId: string }): Promise<Response> {
    await this.page.getByRole('row').filter({ has: this.cell({ recordId, fieldId: 'name' }) }).getByTestId('table-v2-select-record').click();
    const deleted = this.page.waitForResponse(isRecordsDelete);
    await this.page.getByTestId('table-v2-delete-records').click();
    return deleted;
  }

  rows(): Locator {
    return this.page.getByRole('row');
  }
}

export function isRecordsInsert(response: Response): boolean {
  return response.request().method() === 'POST' && /\/api\/v1\/tables-v2\/[^/]+\/records(\?|$)/.test(response.url());
}

export function isFieldRestore(response: Response): boolean {
  return response.request().method() === 'POST' && /\/api\/v1\/tables-v2\/[^/]+\/fields\/[^/]+\/restore/.test(response.url());
}

export function isRecordsUpdate(response: Response): boolean {
  return response.request().method() === 'POST' && isRecordsUpdateUrl.test(response.url());
}

function isFieldDelete(response: Response): boolean {
  return response.request().method() === 'DELETE' && /\/api\/v1\/tables-v2\/[^/]+\/fields\/[^/?]+/.test(response.url());
}

function isRecordsDelete(response: Response): boolean {
  return response.request().method() === 'DELETE' && /\/api\/v1\/tables-v2\/[^/]+\/records(\?|$)/.test(response.url());
}

function isTableCreate(response: Response): boolean {
  return response.request().method() === 'POST' && /\/api\/v1\/tables-v2(\?|$)/.test(response.url());
}

function isFieldCreate(response: Response): boolean {
  return response.request().method() === 'POST' && /\/api\/v1\/tables-v2\/[^/]+\/fields(\?|$)/.test(response.url());
}

function isFilteredRecordsList(response: Response): boolean {
  return isRecordsList(response) && response.request().postDataJSON()?.filters !== undefined;
}

export function isRecordsList(response: Response): boolean {
  return response.request().method() === 'POST' && /\/api\/v1\/tables-v2\/[^/]+\/records\/list/.test(response.url());
}

const isRecordsUpdateUrl = /\/api\/v1\/tables-v2\/[^/]+\/records\/update/;

type CellRef = { recordId: string; fieldId: string };
