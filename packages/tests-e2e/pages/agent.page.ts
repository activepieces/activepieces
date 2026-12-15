import { expect } from '@playwright/test';
import { BasePage } from './base';

export class AgentPage extends BasePage {
  url = '';

  async openWithoutModel({ projectId, agentId }: { projectId: string; agentId: string }): Promise<void> {
    await this.page.goto(`/projects/${projectId}/agents/${agentId}`);
    await expect(this.page.getByRole('button', { name: 'Configure' })).toHaveAttribute('aria-pressed', 'true');
    await expect(this.page.getByTestId('agent-knowledge-base-add')).toBeVisible();
  }

  async uploadKnowledgeFile({ name, content }: { name: string; content: string }): Promise<{ fileId: string }> {
    await this.page.getByTestId('agent-knowledge-base-add').click();
    await this.page.getByRole('menuitem', { name: 'Upload File' }).click();
    const dialog = this.page.getByRole('dialog', { name: 'Add File Source' });
    await expect(dialog).toBeVisible();
    const uploaded = this.page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/knowledge-base/files/upload');
    await dialog.getByTestId('agent-knowledge-base-file-input').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(content) });
    const response = await uploaded;
    expect(response.ok(), await response.text()).toBe(true);
    const file: { id: string } = await response.json();
    await this.page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    return { fileId: file.id };
  }
}
