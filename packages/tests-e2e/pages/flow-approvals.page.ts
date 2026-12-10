import { expect, Locator, Response } from '@playwright/test';
import { BasePage } from './base';

export class FlowApprovalsPage extends BasePage {
  url = '/approvals';

  async visitProject(projectId: string): Promise<void> {
    await this.page.goto(`/projects/${projectId}/automations`);
    await expect(this.page.getByTestId('rail-projects')).toBeVisible();
  }

  async visitApprovals(projectId: string): Promise<void> {
    await this.page.goto(`/projects/${projectId}/approvals`);
  }

  async visitFlow({ projectId, flowId }: { projectId: string; flowId: string }): Promise<void> {
    await this.page.goto(`/projects/${projectId}/flows/${flowId}`);
    await expect(this.page.getByTestId('rf__node-trigger')).toBeVisible();
  }

  pendingApprovalsTab(): Locator {
    return this.page.getByRole('tab', { name: /^Pending approvals/, includeHidden: true });
  }

  row(flowName: string): Locator {
    return this.page.getByRole('row').filter({ hasText: flowName });
  }

  rows(prefix: string): Locator {
    return this.page.getByRole('row').filter({ hasText: prefix });
  }

  async shownNames({ prefix, names }: { prefix: string; names: string[] }): Promise<string[]> {
    const texts = await this.rows(prefix).allInnerTexts();
    return names.filter((name) => texts.some((text) => text.includes(name)));
  }

  emptyState(): Locator {
    return this.page.getByTestId('data-table-empty-state');
  }

  async nextPage(): Promise<void> {
    await this.page.getByRole('button', { name: 'Next', exact: true }).click();
  }

  async previousPage(): Promise<void> {
    await this.page.getByRole('button', { name: 'Previous', exact: true }).click();
  }

  async review(flowName: string): Promise<void> {
    await this.row(flowName).getByRole('button', { name: 'Review', exact: true }).click();
    await expect(this.page.getByTestId('rf__node-trigger')).toBeVisible();
  }

  banner(): Locator {
    return this.page.getByTestId('flow-approval-banner');
  }

  requestApprovalButton(): Locator {
    return this.page.getByRole('button', { name: 'Request approval', exact: true });
  }

  async requestApproval(): Promise<void> {
    const published = this.page.waitForResponse(
      (response) => response.request().method() === 'POST'
        && FLOW_SAVE.test(new URL(response.url()).pathname)
        && response.request().postDataJSON()?.type === 'LOCK_AND_PUBLISH',
    );
    await this.requestApprovalButton().click();
    await expectOk({ response: await published, action: 'Requesting approval' });
  }

  async approve(): Promise<void> {
    const decided = this.waitForDecision('approve');
    await this.page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expectOk({ response: await decided, action: 'Approving' });
  }

  async reject(reason: string): Promise<void> {
    await this.page.getByRole('button', { name: 'Reject', exact: true }).click();
    const dialog = this.page.getByRole('dialog', { name: 'Reject' });
    await dialog.getByRole('textbox').fill(reason);
    const decided = this.waitForDecision('reject');
    await dialog.getByRole('button', { name: 'Reject', exact: true }).click();
    await expectOk({ response: await decided, action: 'Rejecting' });
  }

  async withdraw(): Promise<void> {
    const withdrawn = this.waitForDecision('withdraw');
    await this.page.getByRole('button', { name: 'Withdraw request', exact: true }).click();
    await expectOk({ response: await withdrawn, action: 'Withdrawing' });
  }

  sensitiveSwitch(): Locator {
    return this.page.getByTestId('project-settings-sensitive');
  }

  async openSettings(): Promise<void> {
    await this.page.getByTestId('project-settings-button').click();
  }

  async toggleSensitive(projectId: string): Promise<void> {
    await this.sensitiveSwitch().click();
    const saved = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === `/api/v1/projects/${projectId}`);
    await this.page.getByTestId('project-settings-save').click();
    await expectOk({ response: await saved, action: 'Saving the project settings' });
  }

  private waitForDecision(decision: 'approve' | 'reject' | 'withdraw'): Promise<Response> {
    return this.page.waitForResponse(
      (response) => response.request().method() === 'POST' && new RegExp(`^/api/v1/flow-approval-requests/[^/]+/${decision}$`).test(new URL(response.url()).pathname),
    );
  }
}

async function expectOk({ response, action }: { response: Response; action: string }): Promise<void> {
  expect(response.ok(), `${action} failed with ${response.status()}: ${await response.text()}`).toBe(true);
}

const FLOW_SAVE = /^\/api\/v1\/flows\/[^/]+$/;
