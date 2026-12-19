import type { SerializedValue } from '$lib/types/domain';

const MAX_DEPTH = 6;
const MAX_STRING_LEN = 10_000;
const MAX_COLLECTION_ITEMS = 100;

export function serializeValue(
  input: unknown,
  depth = 0,
  seen = new WeakSet<object>(),
): SerializedValue {
  if (input === undefined) return { type: 'undefined' };
  if (input === null) return { type: 'null' };

  const t = typeof input;
  if (t === 'boolean') return { type: 'boolean', value: input as boolean };
  if (t === 'number') return { type: 'number', value: Object.is(input, -0) ? '-0' : String(input) };
  if (t === 'bigint') return { type: 'bigint', value: `${String(input)}n` };
  if (t === 'symbol') return { type: 'symbol', value: String(input) };
  if (t === 'function') {
    const fn = input as (...args: unknown[]) => unknown;
    return { type: 'function', name: fn.name || 'anonymous' };
  }
  if (t === 'string') {
    const str = input as string;
    if (str.length > MAX_STRING_LEN) {
      return { type: 'string', value: str.slice(0, MAX_STRING_LEN), truncated: true };
    }
    return { type: 'string', value: str };
  }

  const obj = input as object;
  if (obj instanceof Date) {
    return { type: 'date', value: Number.isNaN(obj.getTime()) ? 'Invalid Date' : obj.toISOString() };
  }
  if (obj instanceof RegExp) {
    return { type: 'regexp', value: obj.toString() };
  }
  if (obj instanceof Error) {
    return {
      type: 'error',
      name: obj.name || 'Error',
      message: obj.message || '',
      stack: obj.stack,
    };
  }

  if (seen.has(obj)) return { type: 'circular' };
  if (depth >= MAX_DEPTH) {
    const ctor = obj.constructor?.name || 'Object';
    return { type: 'max-depth', preview: `[${ctor}]` };
  }

  seen.add(obj);

  try {
    if (Array.isArray(obj)) {
      const truncated = obj.length > MAX_COLLECTION_ITEMS;
      const slice = truncated ? obj.slice(0, MAX_COLLECTION_ITEMS) : obj;
      return {
        type: 'array',
        items: slice.map((item) => serializeValue(item, depth + 1, seen)),
        truncated,
      };
    }

    if (obj instanceof Map) {
      const entries: Array<[SerializedValue, SerializedValue]> = [];
      let count = 0;
      for (const [k, v] of obj.entries()) {
        if (count++ >= MAX_COLLECTION_ITEMS) break;
        entries.push([serializeValue(k, depth + 1, seen), serializeValue(v, depth + 1, seen)]);
      }
      return { type: 'map', entries };
    }

    if (obj instanceof Set) {
      const items: SerializedValue[] = [];
      let count = 0;
      for (const item of obj.values()) {
        if (count++ >= MAX_COLLECTION_ITEMS) break;
        items.push(serializeValue(item, depth + 1, seen));
      }
      return { type: 'set', items };
    }

    const keys = Object.keys(obj as Record<string, unknown>);
    const truncated = keys.length > MAX_COLLECTION_ITEMS;
    const limited = truncated ? keys.slice(0, MAX_COLLECTION_ITEMS) : keys;
    const entries: Array<[string, SerializedValue]> = limited.map((key) => {
      try {
        return [key, serializeValue((obj as Record<string, unknown>)[key], depth + 1, seen)];
      } catch (err) {
        return [key, { type: 'string', value: `[Thrown: ${String(err)}]` }];
      }
    });

    return {
      type: 'object',
      className: obj.constructor?.name || 'Object',
      entries,
      truncated,
    };
  } finally {
    seen.delete(obj);
  }
}

export function formatSerializedValue(val: SerializedValue, indent = 0): string {
  const pad = '  '.repeat(indent);
  switch (val.type) {
    case 'undefined':
      return 'undefined';
    case 'null':
      return 'null';
    case 'boolean':
      return String(val.value);
    case 'number':
    case 'bigint':
    case 'symbol':
    case 'regexp':
      return val.value;
    case 'date':
      return `Date(${val.value})`;
    case 'function':
      return `[Function: ${val.name}]`;
    case 'string':
      return indent === 0 ? val.value : JSON.stringify(val.value) + (val.truncated ? '…' : '');
    case 'error':
      return `${val.name}: ${val.message}`;
    case 'circular':
      return '[Circular]';
    case 'max-depth':
      return val.preview;
    case 'array': {
      if (val.items.length === 0) return '[]';
      const inner = val.items.map((item) => formatSerializedValue(item, indent + 1)).join(', ');
      return `[${inner}${val.truncated ? ', …' : ''}]`;
    }
    case 'set': {
      const inner = val.items.map((item) => formatSerializedValue(item, indent + 1)).join(', ');
      return `Set(${val.items.length}) { ${inner} }`;
    }
    case 'map': {
      const inner = val.entries
        .map(([k, v]) => `${formatSerializedValue(k, indent + 1)} => ${formatSerializedValue(v, indent + 1)}`)
        .join(', ');
      return `Map(${val.entries.length}) { ${inner} }`;
    }
    case 'object': {
      if (val.entries.length === 0) return '{}';
      const prefix = val.className && val.className !== 'Object' ? `${val.className} ` : '';
      const lines = val.entries.map(
        ([k, v]) => `${pad}  ${k}: ${formatSerializedValue(v, indent + 1)}`,
      );
      if (val.truncated) lines.push(`${pad}  …`);
      return `${prefix}{\n${lines.join(',\n')}\n${pad}}`;
    }
  }
}
