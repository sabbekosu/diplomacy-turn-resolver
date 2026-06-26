import { describe, it, expect } from 'vitest';
import { PROTOCOL_VERSION } from '../index';

describe('smoke', () => {
  it('exposes a protocol version', () => {
    expect(PROTOCOL_VERSION).toBeGreaterThan(0);
  });
});
