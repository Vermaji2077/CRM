function fixCurrencyMojibake(text: string): string {
  return text
    .replace(/â‚¹/g, '₹')
    .replace(/â‚¬/g, '€')
    .replace(/Â£/g, '£')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDecimal(num: number): string {
  const rounded = Math.round(num * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatNumericAmount(amount: number, symbol: string): string {
  if (!Number.isFinite(amount) || amount <= 0) return '—';
  if (symbol === '₹') {
    if (amount >= 1e7) return `₹${cleanDecimal(amount / 1e7)} Cr`;
    if (amount >= 1e5) return `₹${cleanDecimal(amount / 1e5)} L`;
    if (amount >= 1e3) return `₹${cleanDecimal(amount / 1e3)}K`;
    return `₹${Math.round(amount).toLocaleString('en-IN')}`;
  }
  if (amount >= 1e9) return `${symbol}${cleanDecimal(amount / 1e9)}B`;
  if (amount >= 1e6) return `${symbol}${cleanDecimal(amount / 1e6)}M`;
  if (amount >= 1e3) return `${symbol}${cleanDecimal(amount / 1e3)}K`;
  return `${symbol}${Math.round(amount).toLocaleString('en-US')}`;
}

/**
 * Formats inconsistent, raw-numeric, or mojibake company annual revenue strings
 * into crisp, uniform CRM display labels (e.g. ₹120 Cr, $8.4B, €480M, ₹10–50 Cr).
 */
export function formatCompanyAnnualRevenue(
  raw?: string | number | null,
  fallbackSymbol: string = '₹'
): string {
  if (raw === null || raw === undefined) return '—';

  if (typeof raw === 'number') {
    return formatNumericAmount(raw, fallbackSymbol);
  }

  const cleaned = fixCurrencyMojibake(String(raw));
  if (!cleaned || /^(-+|—|n\/?a|none|unknown|null|undefined)$/i.test(cleaned)) {
    return '—';
  }

  // Strip noisy trailing annotations like "AUM" / "approx" / "est."
  const stripped = cleaned
    .replace(/\b(aum|approx\.?|est\.?|annual|per\s*year|p\.a\.?)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Detect currency symbol prefix
  let symbol = fallbackSymbol;
  if (/^(?:₹|inr\b|rs\.?)/i.test(stripped) || stripped.includes('₹')) symbol = '₹';
  else if (/^(?:\$|usd\b)/i.test(stripped) || stripped.includes('$')) symbol = '$';
  else if (/^(?:€|eur\b)/i.test(stripped) || stripped.includes('€')) symbol = '€';
  else if (/^(?:£|gbp\b)/i.test(stripped) || stripped.includes('£')) symbol = '£';

  // Pure numeric strings like "50000000" or "INR 12500000" -> compact Cr / L / M / B
  const pureNumeric = stripped
    .replace(/^(?:₹|inr|rs\.?|\$|usd|€|eur|£|gbp)\s*/i, '')
    .replace(/,/g, '')
    .trim();
  if (/^\d+(?:\.\d+)?$/.test(pureNumeric)) {
    const val = Number.parseFloat(pureNumeric);
    // Small bare numbers like "120" without unit are ambiguous unless >= 1000
    if (val >= 1000) {
      return formatNumericAmount(val, symbol);
    }
    return symbol === '₹' ? `₹${cleanDecimal(val)} Cr` : `${symbol}${cleanDecimal(val)}M`;
  }

  // Range syntax like "₹10 Cr - ₹50 Cr" or "10-50 Cr"
  const rangeMatch = stripped.match(
    /^(?:₹|inr|rs\.?|\$|usd|€|eur|£|gbp)?\s*(\d+(?:\.\d+)?)\s*(cr|crores?|l|lakhs?|lacs?|m|b|k)?\s*[-–to]+\s*(?:₹|inr|rs\.?|\$|usd|€|eur|£|gbp)?\s*(\d+(?:\.\d+)?)\s*(cr|crores?|l|lakhs?|lacs?|m|b|k)?$/i
  );
  if (rangeMatch) {
    const unitRaw = (rangeMatch[4] || rangeMatch[2] || '').toLowerCase();
    let unit = '';
    if (unitRaw.startsWith('cr')) unit = ' Cr';
    else if (unitRaw.startsWith('l')) unit = ' L';
    else if (unitRaw === 'm') unit = 'M';
    else if (unitRaw === 'b') unit = 'B';
    else if (unitRaw === 'k') unit = 'K';
    return `${symbol}${rangeMatch[1]}–${rangeMatch[3]}${unit}`;
  }

  // Shorthand units like "inr 120 cr", "$ 8.4 b", "₹25 crore+", "60cr"
  const unitMatch = stripped.match(
    /^(?:₹|inr|rs\.?|\$|usd|€|eur|£|gbp)?\s*([\d,]+(?:\.\d+)?)\s*(cr|crores?|l|lakhs?|lacs?|m|million|b|billion|k)(\+)?$/i
  );
  if (unitMatch) {
    const numStr = unitMatch[1].replace(/,/g, '');
    const u = unitMatch[2].toLowerCase();
    const plus = unitMatch[3] || '';
    if (u.startsWith('cr')) return `${symbol}${numStr} Cr${plus}`;
    if (u.startsWith('l')) return `${symbol}${numStr} L${plus}`;
    if (u.startsWith('m')) return `${symbol}${numStr}M${plus}`;
    if (u.startsWith('b')) return `${symbol}${numStr}B${plus}`;
    if (u === 'k') return `${symbol}${numStr}K${plus}`;
  }

  return stripped;
}

export function normalizeCompanyAnnualRevenueInput(
  raw?: string | null,
  fallbackSymbol: string = '₹'
): string {
  const trimmed = fixCurrencyMojibake(String(raw || ''));
  if (!trimmed) return '';
  const formatted = formatCompanyAnnualRevenue(trimmed, fallbackSymbol);
  return formatted === '—' ? '' : formatted;
}

export function getRevenuePresets(currencySymbol: string = '₹'): string[] {
  if (currencySymbol === '₹') {
    return ['₹10 Cr', '₹25 Cr', '₹50 Cr', '₹100 Cr', '₹250 Cr', '₹500 Cr+'];
  }
  return [
    `${currencySymbol}5M`,
    `${currencySymbol}25M`,
    `${currencySymbol}100M`,
    `${currencySymbol}500M`,
    `${currencySymbol}1B+`,
  ];
}
