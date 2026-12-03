import crypto from 'node:crypto';
import type { DriverPlanConfig } from './passInfo';
export { DRIVER_PLANS, getDriverPassInfo, type DriverPlanConfig } from './passInfo';

export function addDaysIso(baseDate: Date, days: number): string {
  const dt = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);
  return dt.toISOString();
}

export function calculateExtendedExpiry(
  currentUntil: string | null,
  durationDays: number
): string {
  const nowMs = Date.now();
  const currentMs = currentUntil ? new Date(currentUntil).getTime() : 0;
  const anchorMs = Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
  return new Date(anchorMs + durationDays * 24 * 60 * 60 * 1000).toISOString();
}

export function getPayFastConfig() {
  const sandbox = (process.env.PAYFAST_SANDBOX ?? 'true').toLowerCase() !== 'false';
  const merchantId = sandbox
    ? process.env.PAYFAST_SANDBOX_MERCHANT_ID?.trim() || '10000100'
    : process.env.PAYFAST_MERCHANT_ID?.trim() || '';
  const merchantKey = sandbox
    ? process.env.PAYFAST_SANDBOX_MERCHANT_KEY?.trim() || '46f0cd694581a'
    : process.env.PAYFAST_MERCHANT_KEY?.trim() || '';
  const passphrase = sandbox
    ? process.env.PAYFAST_SANDBOX_PASSPHRASE?.trim() || ''
    : process.env.PAYFAST_PASSPHRASE?.trim() || '';
  const appUrl = (process.env.APP_URL?.trim() || 'http://localhost:3000').replace(
    /\/+$/,
    ''
  );
  const processUrl = sandbox
    ? 'https://sandbox.payfast.co.za/eng/process'
    : 'https://www.payfast.co.za/eng/process';
  const validateUrl = sandbox
    ? 'https://sandbox.payfast.co.za/eng/query/validate'
    : 'https://www.payfast.co.za/eng/query/validate';

  return {
    sandbox,
    merchantId,
    merchantKey,
    passphrase,
    appUrl,
    processUrl,
    validateUrl,
    merchantIdConfigured: Boolean(merchantId && merchantKey),
  };
}

function payFastEncode(value: string): string {
  return encodeURIComponent(value.trim())
    .replace(/%20/g, '+')
    .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

export function buildPayFastSignature(
  params: Record<string, string>,
  passphrase?: string
): string {
  const pairs: string[] = [];
  for (const [key, val] of Object.entries(params)) {
    if (key === 'signature') continue;
    if (val !== undefined && val !== '') {
      pairs.push(`${key}=${payFastEncode(val)}`);
    }
  }
  if (passphrase && passphrase.trim()) {
    pairs.push(`passphrase=${payFastEncode(passphrase.trim())}`);
  }
  const paramString = pairs.join('&');
  return crypto.createHash('md5').update(paramString).digest('hex');
}

export function buildPayFastItnParamString(rawBody: string): string {
  const search = new URLSearchParams(rawBody);
  const pairs: string[] = [];
  for (const [key, val] of search.entries()) {
    if (key === 'signature') continue;
    pairs.push(`${key}=${payFastEncode(val ?? '')}`);
  }
  return pairs.join('&');
}

export function buildPayFastItnSignature(
  rawBody: string,
  passphrase?: string
): string {
  const base = buildPayFastItnParamString(rawBody);
  const cleanPass = passphrase?.trim();
  const paramString = cleanPass
    ? `${base}${base ? '&' : ''}passphrase=${payFastEncode(cleanPass)}`
    : base;
  return crypto.createHash('md5').update(paramString).digest('hex');
}

export function normalizeSaPhoneForPayFast(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('27') && digits.length === 11) {
    return `0${digits.slice(2)}`;
  }
  if (digits.length === 10 && digits.startsWith('0')) {
    return digits;
  }
  return '';
}

export function buildPayFastCheckoutPayload(input: {
  paymentId: string;
  reference: string;
  userId: string;
  userName: string;
  userPhone: string;
  userEmail?: string;
  plan: DriverPlanConfig;
  source?: 'registration' | 'billing';
}): {
  processUrl: string;
  sandbox: boolean;
  fields: Record<string, string>;
} {
  const pf = getPayFastConfig();
  const [firstName, ...rest] = input.userName.trim().split(/\s+/);
  const lastName = rest.join(' ') || 'Driver';
  const sourceParam = input.source === 'registration' ? '&source=registration' : '';
  const cleanEmail =
    input.userEmail?.trim() || (pf.sandbox ? 'sbtu01@payfast.co.za' : '');
  const cleanCell = normalizeSaPhoneForPayFast(input.userPhone);

  const fields: Record<string, string> = {
    merchant_id: pf.merchantId,
    merchant_key: pf.merchantKey,
    return_url: `${pf.appUrl}/billing?status=success&ref=${encodeURIComponent(input.reference)}${sourceParam}`,
    cancel_url: `${pf.appUrl}/billing?status=cancelled&ref=${encodeURIComponent(input.reference)}${sourceParam}`,
    notify_url: `${pf.appUrl}/api/payments/payfast/itn`,
    name_first: firstName || 'Driver',
    name_last: lastName,
    ...(cleanEmail ? { email_address: cleanEmail } : {}),
    ...(cleanCell ? { cell_number: cleanCell } : {}),
    m_payment_id: input.reference,
    amount: input.plan.amountZar.toFixed(2),
    item_name: `LiftShare SA - ${input.plan.shortLabel}`,
    item_description: input.plan.description,
    custom_str1: input.paymentId,
    custom_str2: input.userId,
    custom_str3: input.plan.id,
  };

  fields.signature = buildPayFastSignature(fields, pf.passphrase);

  return {
    processUrl: pf.processUrl,
    sandbox: pf.sandbox,
    fields,
  };
}

export function getBankEftDetails() {
  return {
    bankName: process.env.BANK_NAME?.trim() || 'Capitec Business / FNB',
    accountHolder:
      process.env.BANK_ACCOUNT_HOLDER?.trim() ||
      'ClubRugbyTickets (Pty) Ltd (t/a LiftShare SA)',
    accountNumber:
      process.env.BANK_ACCOUNT_NUMBER?.trim() || 'Configure BANK_ACCOUNT_NUMBER in .env',
    branchCode: process.env.BANK_BRANCH_CODE?.trim() || '470010',
    snapScanUrl: process.env.SNAPSCAN_URL?.trim() || '',
  };
}
