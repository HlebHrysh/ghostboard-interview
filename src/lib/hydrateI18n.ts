const ARG0 = '__gb_arg0__';
const ARG1 = '__gb_arg1__';
const ARG0_UPPER = '__GB_ARG0__';
const ARG1_UPPER = '__GB_ARG1__';

export interface SerializedFnTemplate {
  __gbFnTpl: string;
}

export type SerializedI18n<T> = {
  [K in keyof T]: T[K] extends (...args: never[]) => string
    ? SerializedFnTemplate
    : T[K] extends Array<infer U>
      ? Array<SerializedI18n<U>>
      : T[K] extends Record<string, unknown>
        ? SerializedI18n<T[K]>
        : T[K];
};

function isSerializedFn(val: unknown): val is SerializedFnTemplate {
  return (
    typeof val === 'object' &&
    val !== null &&
    '__gbFnTpl' in val &&
    typeof (val as SerializedFnTemplate).__gbFnTpl === 'string'
  );
}

/**
 * Converts an i18n dictionary containing formatter functions into a JSON-serializable
 * structure safe to pass across the Next.js Server Component -> Client Component boundary.
 */
export function serializeI18n<T>(input: T): SerializedI18n<T> {
  if (typeof input === 'function') {
    const fn = input as (...args: unknown[]) => string;
    return { __gbFnTpl: String(fn(ARG0, ARG1)) } as SerializedI18n<T>;
  }
  if (Array.isArray(input)) {
    return input.map((item) => serializeI18n(item)) as SerializedI18n<T>;
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      out[key] = serializeI18n(value);
    }
    return out as SerializedI18n<T>;
  }
  return input as SerializedI18n<T>;
}

/**
 * Reconstructs runtime formatter functions from a serialized i18n object on the client.
 */
export function hydrateI18n<T>(input: SerializedI18n<T>): T {
  if (isSerializedFn(input)) {
    const tpl = input.__gbFnTpl;
    return ((a?: unknown, b?: unknown) => {
      const s0 = String(a ?? '');
      const s1 = String(b ?? '');
      return tpl
        .replaceAll(ARG0_UPPER, s0.toUpperCase())
        .replaceAll(ARG0, s0)
        .replaceAll(ARG1_UPPER, s1.toUpperCase())
        .replaceAll(ARG1, s1);
    }) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => hydrateI18n(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      out[key] = hydrateI18n(value as SerializedI18n<unknown>);
    }
    return out as T;
  }
  return input as unknown as T;
}
