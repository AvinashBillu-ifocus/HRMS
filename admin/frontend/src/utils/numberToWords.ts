const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function convertBelowHundred(num: number): string {
  if (num < 20) return ONES[num];
  const ten = Math.floor(num / 10);
  const one = num % 10;
  return one ? `${TENS[ten]} ${ONES[one]}` : TENS[ten];
}

function convertBelowThousand(num: number): string {
  const hundred = Math.floor(num / 100);
  const rest = num % 100;
  if (!hundred) return convertBelowHundred(rest);
  if (!rest) return `${ONES[hundred]} Hundred`;
  return `${ONES[hundred]} Hundred ${convertBelowHundred(rest)}`;
}

/**
 * Converts a numeric INR annual CTC into Indian numbering words.
 * Example: 1250000 -> "Twelve Lakh Fifty Thousand Rupees Only"
 */
export function convertAmountToIndianWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  let n = Math.floor(amount);

  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const remainder = n;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${convertBelowThousand(crore)} Crore`);
  if (lakh > 0) parts.push(`${convertBelowHundred(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${convertBelowHundred(thousand)} Thousand`);
  if (remainder > 0) parts.push(convertBelowThousand(remainder));

  return parts.length > 0 ? `${parts.join(' ')} Rupees Only` : '';
}
