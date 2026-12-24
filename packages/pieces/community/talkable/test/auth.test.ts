import { describe, expect, it } from 'vitest';
import { talkable } from '../src';
import { talkableAuth } from '../src/lib/common/auth';

describe('talkableAuth', () => {
  it('keeps the connection field names and hides the key', () => {
    expect(talkableAuth.props.site.type).toBe('SHORT_TEXT');
    expect(talkableAuth.props.api_key.type).toBe('SECRET_TEXT');
  });

  it('is the connection of the piece', () => {
    expect(talkable.auth).toBe(talkableAuth);
  });
});
