// Query strings can hold anything; NaN would reach MongoDB as "no limit" and return the whole collection.
const wholeNumberOr = (value: number, fallback: number) => (Number.isFinite(value) ? Math.floor(value) : fallback);

export const buildPagination = (page = 1, limit = 10) => {
  const safePage = Math.max(1, wholeNumberOr(page, 1));
  const safeLimit = Math.min(100, Math.max(1, wholeNumberOr(limit, 10)));
  const skip = (safePage - 1) * safeLimit;
  return { page: safePage, limit: safeLimit, skip };
};

