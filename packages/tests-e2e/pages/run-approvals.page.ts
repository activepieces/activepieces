import { expect } from '@playwright/test';
import { BasePage } from './base';

export class RunApprovalsPage extends BasePage {
  url = '';

  async open(approvalLink: string) {
    await this.page.goto(approvalLink);
  }

  async choose(choice: 'Approve' | 'Disapprove') {
    const answered = this.page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('/confirm?'));
    await this.button(choice).click();
    const response = await answered;
    expect(response.ok(), `The ${choice} call failed with ${response.status()}`).toBe(true);
  }

  async expectConfirmation(flowName: string) {
    await expect(this.title()).toHaveText('Confirm your response');
    await expect(this.page.getByText(flowName)).toBeVisible();
    await expect(this.button('Approve')).toBeVisible();
    await expect(this.button('Disapprove')).toBeVisible();
  }

  async expectRecorded(message: string) {
    await expect(this.title()).toHaveText('Response recorded');
    await expect(this.page.getByText(message)).toBeVisible();
  }

  async expectAlreadyResponded() {
    await expect(this.title()).toHaveText('Already responded');
    await expect(this.button('Approve')).toHaveCount(0);
  }

  private button(name: 'Approve' | 'Disapprove') {
    return this.page.getByRole('button', { name, exact: true });
  }

  private title() {
    return this.page.getByRole('heading', { level: 1 });
  }
}
