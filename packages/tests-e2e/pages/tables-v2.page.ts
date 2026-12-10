import { Locator, Response } from '@playwright/test';
import { BasePage } from './base';

export class TablesV2Page extends BasePage {
  url = '/tables-v2';

  async open({ tableExternalId }: { tableExternalId: string }): Promise<Response> {
    const listed = this.page.waitForResponse(isRecordsList);
    await this.page.goto(`${this.url}/${tableExternalId}`);
    return listed;
  }

  async reload(): Promise<Response> {
    const listed = this.page.waitForResponse(isRecordsList);
    await this.page.reload();
    return listed;
  }

  cell({ recordId, fieldId }: CellRef): Locator {
    return this.page.getByTestId(`data-grid-cell-${recordId}-${fieldId}`);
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
}

function isRecordsList(response: Response): boolean {
  return response.request().method() === 'POST' && /\/api\/v1\/tables-v2\/[^/]+\/records\/list/.test(response.url());
}

function isRecordsUpdate(response: Response): boolean {
  return response.request().method() === 'POST' && /\/api\/v1\/tables-v2\/[^/]+\/records\/update/.test(response.url());
}

type CellRef = { recordId: string; fieldId: string };
