const FORMULA_PREFIX_REGEX = /^[\s]*[=+\-@\t\r]/;

export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (str && FORMULA_PREFIX_REGEX.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
