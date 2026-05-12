import type { VerifiedTransactionData, CheckoutError } from '../types';

interface VerifyOptions {
  endpoint: string;
  reference: string;
  delay?: number;
  retries?: number;
  retryInterval?: number;
}

export async function verifyTransaction(
  options: VerifyOptions
): Promise<VerifiedTransactionData> {
  const {
    endpoint,
    reference,
    delay = 2000,
    retries = 3,
    retryInterval = 3000,
  } = options;

  if (delay > 0) {
    await sleep(delay);
  }

  let lastError: CheckoutError | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const separator = endpoint.includes('?') ? '&' : '?';
      const url = `${endpoint}${separator}reference=${encodeURIComponent(reference)}`;

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Verify endpoint returned ${response.status}`);
      }

      const json = await response.json();
      const data = json.data || json;

      const txStatus = data.status || data.gateway_response;
      const isSuccess = txStatus === 'success';

      return {
        success: isSuccess,
        status: data.status || 'pending',
        reference: data.reference || reference,
        amount: data.amount || 0,
        currency: data.currency || 'NGN',
        raw: json,
      };
    } catch (err) {
      lastError = {
        code: 'VERIFICATION_FAILED',
        message: `Verification attempt ${attempt + 1} failed: ${
          err instanceof Error ? err.message : 'Unknown error'
        }`,
        originalError: err,
      };

      if (attempt < retries) {
        await sleep(retryInterval);
      }
    }
  }

  throw lastError;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
