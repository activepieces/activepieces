import { BasePage } from './base';

export class AgentToolsPage extends BasePage {
  url = '';

  async openAndReadPiecePickerAudience({ projectId, agentId }: { projectId: string; agentId: string }): Promise<string | null> {
    const pickerRequest = this.page.waitForRequest((request) => {
      const url = new URL(request.url());
      return url.pathname === '/api/v1/pieces' && url.searchParams.get('suggestionType') === 'ACTION';
    });
    await this.page.goto(`/projects/${projectId}/agents/${agentId}`);
    return new URL((await pickerRequest).url()).searchParams.get('audience');
  }
}
