import { describe, expect, it } from 'vitest';
import { clickup } from '../src';
import { taskEventTriggerOutputSchema } from '../src/lib/output-schemas';
import { sampleTask } from '../src/lib/triggers';

describe('PIE-1955: the sample task has the shape of a real task', () => {
  it.each(['assignees', 'tags', 'checklists'] as const)('%s holds objects', (key) => {
    expect(sampleTask[key][0]).toBeTypeOf('object');
  });

  it('priority is an object', () => {
    expect(sampleTask.priority).toBeTypeOf('object');
  });

  it('the tag trigger sample has a task', () => {
    expect(clickup.triggers()['task_tag_updated'].sampleData).toHaveProperty('task.id');
  });
});

describe('PIE-1988: samples follow the documented payload', () => {
  it.each(['clickup_trigger_task_comment_posted', 'clickup_trigger_task_comment_updated'])('%s', (name) => {
    const comment = firstHistoryItem(name)['comment'];
    expect(comment).toHaveProperty('text_content');
    expect(comment).toHaveProperty('comment.0.text');
  });

  it('Task Created has a status object in after', () => {
    expect(firstHistoryItem('clickup_trigger_task_created')['after']).toHaveProperty('status');
  });

  it('the output schema lists the comment text', () => {
    expect(JSON.stringify(taskEventTriggerOutputSchema)).toContain('text_content');
  });
});

function firstHistoryItem(name: string): Record<string, unknown> {
  const sample = clickup.triggers()[name].sampleData as { history_items: Record<string, unknown>[] };
  return sample.history_items[0];
}
