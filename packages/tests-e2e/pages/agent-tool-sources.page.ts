import { expect } from '@playwright/test';
import { BasePage } from './base';

export class AgentToolSourcesPage extends BasePage {
  url = '';

  async open({ projectId, agentId }: { projectId: string; agentId: string }): Promise<void> {
    await this.page.goto(`/projects/${projectId}/agents/${agentId}`);
    await expect(this.trigger()).toBeVisible();
  }

  trigger() {
    return this.page.getByTestId('tool-sources-trigger');
  }

  menu() {
    return this.page.getByTestId('tool-sources-menu');
  }

  source(job: ToolJob) {
    return this.menu().getByTestId(`tool-source-${job}`);
  }

  async openMenu(): Promise<void> {
    await this.trigger().click();
    await expect(this.menu()).toBeVisible();
  }

  async pickSource({ job, option }: { job: ToolJob; option: string }): Promise<void> {
    await this.source(job).hover();
    const options = this.page.getByTestId(`tool-source-${job}-options`);
    await expect(options).toBeVisible();
    await options.getByRole('option', { name: option, exact: true }).click();
    await expect(this.source(job)).toContainText(option);
    await this.page.keyboard.press('Escape');
    if (await this.menu().isVisible()) {
      await this.page.keyboard.press('Escape');
    }
    await expect(this.menu()).toBeHidden();
  }

  async publish({ agentId }: { agentId: string }): Promise<void> {
    const saved = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === `/api/v1/agents/${agentId}`);
    await this.page.getByRole('button', { name: 'Publish' }).click();
    const response = await saved;
    expect(response.ok(), await response.text()).toBe(true);
  }
}

type ToolJob = 'search' | 'images' | 'scrape';
