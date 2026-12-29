export const objectIdPattern = /^[a-f\d]{24}$/i;

export const isObjectId = (value: unknown): value is string => typeof value === "string" && objectIdPattern.test(value);

/** With `field`, only matches a duplicate on that field's index. */
export const isDuplicateKeyError = (error: unknown, field?: string) => {
  const { code, keyPattern } = (error ?? {}) as { code?: unknown; keyPattern?: Record<string, unknown> };
  return code === 11000 && (!field || Boolean(keyPattern && field in keyPattern));
};
