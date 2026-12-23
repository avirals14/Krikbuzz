export function toSequence(value) {
  if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
  if (typeof value === 'bigint') value = Number(value);
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid sequence');
  return value;
}
