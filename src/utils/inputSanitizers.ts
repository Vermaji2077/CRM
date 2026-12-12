/**
 * Remove all whitespace characters (used for email and password fields).
 */
export function stripWhitespace(value: string): string {
  return value.replace(/\s+/g, '');
}

/**
 * Strip leading spaces and collapse consecutive spaces into a single space (used for name/department fields).
 */
export function collapseMultipleSpaces(value: string): string {
  return value.replace(/^\s+/, '').replace(/\s{2,}/g, ' ');
}

export function hasWhitespace(value: string): boolean {
  return /\s/.test(value);
}

export function hasMultipleSpaces(value: string): boolean {
  return /\s{2,}/.test(value);
}
