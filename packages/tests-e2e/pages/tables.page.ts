import { expect, Locator, Response } from '@playwright/test';
import { BasePage } from './base';

export class TablesPage extends BasePage {
  url = '/tables';

  async open({ tableId }: { tableId: string }): Promise<Response> {
    const listed = this.page.waitForResponse(isRecordsList);
    await this.page.goto(`${this.url}/${tableId}`);
    return listed;
  }

  async reload(): Promise<Response> {
    const listed = this.page.waitForResponse(isRecordsList);
    await this.page.reload();
    return listed;
  }

  cell({ rowIndex, fieldId }: { rowIndex: number; fieldId: string }): Locator {
    return this.page.getByTestId(`table-cell-${rowIndex}-${fieldId}`);
  }

  async editCell({ at, text }: { at: { rowIndex: number; fieldId: string }; text: string }): Promise<Response> {
    await this.cell(at).dblclick();
    const editor = this.cell(at).getByRole('textbox');
    await editor.fill(text);
    const saved = this.page.waitForResponse(isRecordUpdate);
    await editor.press('Enter');
    await expect(editor).toBeHidden();
    return saved;
  }
}

function isRecordsList(response: Response): boolean {
  return response.request().method() === 'GET' && /\/api\/v1\/records(\?|$)/.test(response.url());
}

function isRecordUpdate(response: Response): boolean {
  return response.request().method() === 'POST' && /\/api\/v1\/records\/[^/?]+/.test(response.url());
}
