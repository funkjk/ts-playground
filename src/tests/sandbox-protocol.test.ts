import { describe, expect, it } from 'vitest';
import { serializeValue, formatSerializedValue } from '$lib/sandbox/serializer';
import {
  SANDBOX_ATTRIBUTE,
  SANDBOX_CHANNEL,
  isValidSandboxMessage,
} from '$lib/sandbox/harness';

describe('sandbox security & protocol', () => {
  it('enforces sandbox="allow-scripts" strictly without allow-same-origin', () => {
    expect(SANDBOX_ATTRIBUTE).toBe('allow-scripts');
    expect(SANDBOX_ATTRIBUTE).not.toContain('allow-same-origin');
    expect(SANDBOX_ATTRIBUTE).not.toContain('allow-top-navigation');
    expect(SANDBOX_ATTRIBUTE).not.toContain('allow-popups');
  });

  it('validates channel and runId nonce on incoming postMessage payloads', () => {
    const activeRunId = 'run-123';
    expect(
      isValidSandboxMessage(
        { channel: SANDBOX_CHANNEL, runId: 'run-123', type: 'ready' },
        activeRunId,
      ),
    ).toBe(true);
    expect(
      isValidSandboxMessage(
        { channel: SANDBOX_CHANNEL, runId: 'stale-run', type: 'ready' },
        activeRunId,
      ),
    ).toBe(false);
    expect(
      isValidSandboxMessage({ channel: 'other', runId: 'run-123', type: 'ready' }, activeRunId),
    ).toBe(false);
    expect(isValidSandboxMessage(null, activeRunId)).toBe(false);
  });

  it('safely serializes circular references, errors, maps, and deep objects', () => {
    const circular: Record<string, unknown> = { name: 'node' };
    circular.self = circular;
    const serialized = serializeValue(circular);
    expect(serialized.type).toBe('object');
    if (serialized.type === 'object') {
      const selfEntry = serialized.entries.find(([k]) => k === 'self');
      expect(selfEntry?.[1]).toEqual({ type: 'circular' });
    }
    expect(formatSerializedValue(serialized)).toContain('[Circular]');

    const err = serializeValue(new TypeError('boom'));
    expect(err.type).toBe('error');
    if (err.type === 'error') {
      expect(err.name).toBe('TypeError');
      expect(err.message).toBe('boom');
    }

    const longString = serializeValue('x'.repeat(12_000));
    expect(longString.type).toBe('string');
    if (longString.type === 'string') {
      expect(longString.truncated).toBe(true);
      expect(longString.value.length).toBeLessThanOrEqual(10_005);
    }
  });
});
