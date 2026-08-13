import type { CheckoutSuccessData } from '../types';

export const DEFAULT_CALLBACK_URL =
  'https://paystack-rn-checkout.localhost/callback';

const PAYSTACK_CANCEL_PATTERNS = [
  'paystack.com/close',
  'checkout/close',
] as const;

export function parseQueryParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  try {
    const queryString = url.includes('?') ? url.split('?')[1] : '';
    if (!queryString) return params;
    const cleanQuery = queryString.split('#')[0];
    cleanQuery.split('&').forEach((pair) => {
      const [key, value] = pair.split('=');
      if (key) {
        params[decodeURIComponent(key)] = decodeURIComponent(value || '');
      }
    });
  } catch {
    // Silently fail on malformed URLs
  }
  return params;
}

export function detectSuccessRedirect(
  url: string,
  callbackUrl: string = DEFAULT_CALLBACK_URL
): CheckoutSuccessData | null {
  if (!url) return null;

  const normalizedUrl = url.toLowerCase();
  const normalizedCallback = callbackUrl.toLowerCase();

  // Only intercept navigations to the configured callback URL.
  // Matching on trxref= alone was removed: any URL with that param
  // would trigger a false success, enabling spoofed payments.
  if (!normalizedUrl.startsWith(normalizedCallback)) return null;

  const params = parseQueryParams(url);
  const reference = params['trxref'] || params['reference'];
  if (!reference) return null;

  return {
    reference,
    status: params['status'] || 'success',
    redirectUrl: url,
    transactionId: params['transaction_id'] || params['id'],
  };
}

export function detectCancelRedirect(url: string): boolean {
  if (!url) return false;
  const normalizedUrl = url.toLowerCase();
  return PAYSTACK_CANCEL_PATTERNS.some((pattern) =>
    normalizedUrl.includes(pattern)
  );
}

export function buildCheckoutUrl(accessCode: string): string {
  return `https://checkout.paystack.com/${encodeURIComponent(accessCode)}`;
}

// Mirrors react-native-webview's own origin extraction so the value we
// whitelist is matched the same way it checks navigations internally.
export function getUrlOrigin(url: string): string {
  const result = /^[A-Za-z][A-Za-z0-9+\-.]+:(\/\/)?[^/]*/.exec(url);
  return result === null ? '' : result[0];
}

export function validateTransaction(transaction: {
  access_code?: string;
  authorization_url?: string;
  reference?: string;
}): string | null {
  if (!transaction) return 'Transaction object is required';
  if (!transaction.access_code && !transaction.authorization_url) {
    return 'Transaction must have either access_code or authorization_url';
  }
  if (transaction.authorization_url && !transaction.authorization_url.startsWith('https://')) {
    return 'authorization_url must use HTTPS';
  }
  if (!transaction.reference) {
    return 'Transaction must have a reference';
  }
  return null;
}
