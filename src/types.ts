// ─── Primitive Types ─────────────────────────────────────────

/**
 * Possible statuses a Paystack transaction can have once verified.
 */
export type TransactionStatus =
  | 'success'
  | 'failed'
  | 'abandoned'
  | 'pending'
  | 'reversed'
  | 'queued';

/**
 * Payment channels available in the Paystack checkout.
 *
 * Channels are configured **server-side** during transaction initialization.
 * They cannot be changed after a transaction is created.
 *
 * @example
 * // Allow only card and bank transfer on your backend:
 * const body: InitializeTransactionBody = {
 *   email: 'user@example.com',
 *   amount: 500000,
 *   channels: ['card', 'bank_transfer'],
 * };
 */
export type PaymentChannel =
  | 'card'
  | 'bank'
  | 'ussd'
  | 'qr'
  | 'mobile_money'
  | 'bank_transfer'
  | 'eft'
  | 'apple_pay';

/**
 * Currencies supported by Paystack.
 * Set the currency on your backend during transaction initialization.
 */
export type PaystackCurrency = 'NGN' | 'GHS' | 'ZAR' | 'USD' | 'KES';

// ─── Backend Transaction Types ───────────────────────────────

/**
 * The request body to send to your backend's initialize endpoint.
 * Your backend forwards this (plus your secret key) to Paystack's
 * `POST /transaction/initialize` API.
 *
 * @example
 * const res = await fetch('https://api.yourapp.com/payments/initialize', {
 *   method: 'POST',
 *   headers: { 'Content-Type': 'application/json' },
 *   body: JSON.stringify({
 *     email: 'user@example.com',
 *     amount: 500000, // ₦5,000 in kobo
 *     channels: ['card', 'bank_transfer'],
 *   } satisfies InitializeTransactionBody),
 * });
 */
export interface InitializeTransactionBody {
  /** Customer's email address. Required by Paystack. */
  email: string;
  /**
   * Amount in the **smallest currency unit**.
   * For NGN: kobo (₦1 = 100 kobo, so ₦5,000 = `500000`).
   * For GHS: pesewas. For ZAR: cents. For USD/KES: cents.
   */
  amount: number;
  /**
   * Payment channels to show in the Paystack checkout.
   * Omit to allow all channels enabled on your Paystack account.
   */
  channels?: PaymentChannel[];
  /**
   * Transaction currency. Defaults to your Paystack account's settlement currency.
   */
  currency?: PaystackCurrency;
  /**
   * Arbitrary metadata to attach to the transaction.
   * Returned as-is in webhooks and verification responses.
   */
  metadata?: Record<string, unknown>;
  /** Split code for multi-split transactions. */
  split_code?: string;
  /** Subaccount code for subaccount-based transactions. */
  subaccount?: string;
}

/**
 * The transaction data returned by your backend after calling
 * Paystack's `POST /transaction/initialize` endpoint.
 *
 * Your backend must call Paystack with your **secret key** and return
 * this data to the app. Never initialize transactions client-side.
 *
 * @example
 * // From your backend response:
 * const { data } = await res.json();
 * // data is an InitializedTransaction
 */
export interface InitializedTransaction {
  /** Paystack access code — used to build the hosted checkout URL. */
  access_code: string;
  /** Direct URL to the Paystack-hosted checkout page. */
  authorization_url: string;
  /** Unique transaction reference — always store this for verification. */
  reference: string;
}

// ─── Checkout Configuration ──────────────────────────────────

/**
 * Core configuration for `<PaystackCheckout />` and `usePaystackCheckout`.
 * Shared props that can also be set globally via `<PaystackProvider />`.
 */
export interface PaystackCheckoutConfig {
  /** The initialized transaction object returned by your backend. */
  transaction: InitializedTransaction;

  /**
   * Called when the customer completes the checkout flow in the WebView.
   *
   * **Important:** This means the checkout UI completed — it does NOT
   * guarantee funds have moved. Always verify via `onVerified` and/or
   * webhooks before delivering value.
   */
  onSuccess: (data: CheckoutSuccessData) => void;

  /**
   * Called when the checkout closes without a completed payment.
   * Also called when `autoClose` auto-dismisses the modal after success —
   * check `data.reason === 'auto_closed'` to distinguish that case.
   */
  onCancel: (data: CheckoutCancelData) => void;

  /** Called on WebView load errors or if verification fails after all retries. */
  onError?: (error: CheckoutError) => void;

  /** Called on every WebView URL navigation — useful for debugging. */
  onNavigationChange?: (url: string) => void;

  /**
   * Your backend's verification endpoint URL.
   * When set, the SDK automatically calls this after `onSuccess` fires.
   *
   * The endpoint receives `?reference=<ref>` and should proxy to
   * Paystack's `GET /transaction/verify/:reference` using your secret key.
   *
   * @example 'https://api.yourapp.com/payments/verify'
   */
  verifyEndpoint?: string;

  /**
   * Called after the SDK verifies the transaction with your backend.
   * Only fires when `verifyEndpoint` is set.
   *
   * Use this for immediate UI feedback (e.g. show a success screen).
   * Use webhooks for fulfillment (orders, access grants, etc.).
   */
  onVerified?: (data: VerifiedTransactionData) => void;

  /**
   * Milliseconds to wait before the first verification attempt.
   * A small delay prevents racing Paystack's own processing.
   * @default 2000
   */
  verifyDelay?: number;

  /**
   * Maximum number of verification attempts before giving up.
   * Each failed attempt waits `retryInterval` ms before retrying.
   * @default 3
   */
  verifyRetries?: number;

  /**
   * The callback URL your backend passes to Paystack as `callback_url`
   * during transaction initialization. The SDK intercepts navigation to
   * this URL to detect payment completion before it loads in the WebView.
   *
   * **This must match exactly what your backend sends to Paystack.**
   *
   * @default 'https://paystack-rn-checkout.localhost/callback'
   */
  callbackUrl?: string;
}

// ─── Callback Data Types ─────────────────────────────────────

/** Passed to the `onSuccess` callback when checkout completes. */
export interface CheckoutSuccessData {
  /**
   * The Paystack transaction reference.
   * Pass this to your backend's verify endpoint to confirm payment.
   */
  reference: string;
  /** Status string from the redirect params. Typically `'success'`. */
  status: string;
  /** The full redirect URL the SDK intercepted. */
  redirectUrl?: string;
  /** Paystack's internal transaction ID, if present in the redirect params. */
  transactionId?: string;
}

/** Passed to the `onCancel` callback when checkout closes without payment. */
export interface CheckoutCancelData {
  /**
   * The transaction reference at the time of cancellation.
   * May be an empty string if the checkout was closed before a reference was set.
   */
  reference: string;
  /**
   * Why the checkout closed:
   *
   * - `'user_closed'` — customer pressed the close/back button
   * - `'navigation_blocked'` — checkout tried to navigate to a blocked URL
   * - `'timeout'` — operation timed out
   * - `'auto_closed'` — modal auto-dismissed after a successful payment (via `autoClose` prop)
   */
  reason: 'user_closed' | 'navigation_blocked' | 'timeout' | 'auto_closed';
}

/** Describes an error that occurred during checkout or verification. */
export interface CheckoutError {
  /**
   * Machine-readable error category:
   *
   * - `'WEBVIEW_ERROR'` — the WebView failed to load the checkout page
   * - `'NETWORK_ERROR'` — a network request failed
   * - `'VERIFICATION_FAILED'` — all verification attempts failed
   * - `'TIMEOUT'` — an operation exceeded the time limit
   * - `'INVALID_TRANSACTION'` — the transaction object is missing required fields
   * - `'UNKNOWN'` — unclassified error
   */
  code:
    | 'WEBVIEW_ERROR'
    | 'NETWORK_ERROR'
    | 'VERIFICATION_FAILED'
    | 'TIMEOUT'
    | 'INVALID_TRANSACTION'
    | 'UNKNOWN';
  /** Human-readable description of what went wrong. */
  message: string;
  /** The original error object that caused this, if available. */
  originalError?: unknown;
}

// ─── Verified Transaction ────────────────────────────────────

/** Returned by `onVerified` after the SDK verifies a transaction with your backend. */
export interface VerifiedTransactionData {
  /**
   * `true` when `status === 'success'`.
   * Convenience field — always check `status` for full detail.
   */
  success: boolean;
  /** The transaction status as confirmed by Paystack. */
  status: TransactionStatus;
  /** The verified transaction reference. */
  reference: string;
  /**
   * Amount in the smallest currency unit (e.g. kobo for NGN).
   * Divide by 100 to display in major units (e.g. `amount / 100` → ₦).
   */
  amount: number;
  /** The transaction currency. */
  currency: PaystackCurrency;
  /**
   * The raw JSON response body from your verify endpoint.
   * Use this if you need fields not mapped to the other properties.
   */
  raw: Record<string, unknown>;
}

// ─── Provider Config ─────────────────────────────────────────

/**
 * Default configuration for `<PaystackProvider />`.
 * Any value set here is used as the default for all `<PaystackCheckout />`
 * and `usePaystackCheckout` calls under the provider.
 * Per-checkout props always take precedence.
 */
export interface PaystackProviderConfig {
  /**
   * Default callback URL to intercept as the "payment done" signal.
   * Must match the `callback_url` your backend sends to Paystack.
   * @default 'https://paystack-rn-checkout.localhost/callback'
   */
  callbackUrl?: string;
  /**
   * Default verify endpoint for all checkouts under this provider.
   * @example 'https://api.yourapp.com/payments/verify'
   */
  verifyEndpoint?: string;
  /**
   * Default milliseconds to wait before the first verification attempt.
   * @default 2000
   */
  verifyDelay?: number;
  /**
   * Default maximum verification retry attempts on network failure.
   * @default 3
   */
  verifyRetries?: number;
}

// ─── Hook Types ──────────────────────────────────────────────

/** Options for `usePaystackCheckout`. */
export interface UsePaystackCheckoutOptions {
  /**
   * Called when the customer completes the checkout flow.
   * Does not guarantee funds moved — use `onVerified` or webhooks.
   */
  onSuccess?: (data: CheckoutSuccessData) => void;
  /**
   * Called when the customer cancels or the checkout is closed
   * before payment completes.
   */
  onCancel?: () => void;
  /** Called on checkout or verification errors. */
  onError?: (error: CheckoutError) => void;
  /**
   * Called after automatic verification completes.
   * Requires `verifyEndpoint` to be set (or set via `<PaystackProvider />`).
   */
  onVerified?: (data: VerifiedTransactionData) => void;
  /**
   * Your backend's verify endpoint URL.
   * Enables automatic verification after payment.
   * @example 'https://api.yourapp.com/payments/verify'
   */
  verifyEndpoint?: string;
  /**
   * Whether to automatically verify the transaction after success.
   * Defaults to `true` when `verifyEndpoint` is provided.
   * @default true (when verifyEndpoint is set)
   */
  autoVerify?: boolean;
}

/**
 * The checkout lifecycle state.
 *
 * State machine transitions:
 * ```
 * idle ──open()──▶ checkout ──success──▶ verifying ──▶ success
 *                                                   └──▶ failed
 *              └──cancel──▶ cancelled
 *              └──error──▶  error
 * ```
 */
export type CheckoutState =
  | 'idle'
  | 'loading'
  | 'checkout'
  | 'verifying'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'error';

/** Return value of `usePaystackCheckout`. */
export interface UsePaystackCheckoutReturn {
  /** Current lifecycle state of the checkout. */
  state: CheckoutState;

  /**
   * Open the checkout modal for a given transaction.
   * Call this after your backend returns an initialized transaction.
   *
   * @example
   * const { data } = await fetch('/payments/initialize', { ... }).then(r => r.json());
   * checkout.open(data);
   */
  open: (transaction: InitializedTransaction) => void;

  /**
   * Programmatically close the checkout modal.
   * If payment has not completed, this fires `onCancel`.
   */
  close: () => void;

  /** Reference for the current or most recent transaction. `null` when idle. */
  reference: string | null;

  /** The last error. Only set when `state === 'error'`. */
  error: CheckoutError | null;

  /** Whether the checkout modal is currently visible. */
  isVisible: boolean;

  /**
   * Verification result from `onVerified`.
   * Available when `state === 'success'` or `state === 'failed'`.
   */
  verifiedData: VerifiedTransactionData | null;

  /** The current active transaction object, if any. */
  currentTransaction: InitializedTransaction | null;

  /**
   * Pass to `<PaystackCheckout onSuccess={checkout.handleSuccess} />`.
   * Handles internal state transitions and triggers verification.
   */
  handleSuccess: (data: CheckoutSuccessData) => void;

  /**
   * Pass to `<PaystackCheckout onCancel={checkout.handleCancel} />`.
   * Handles internal state transition to `'cancelled'`.
   */
  handleCancel: () => void;

  /**
   * Pass to `<PaystackCheckout onError={checkout.handleError} />`.
   * Handles internal state transition to `'error'`.
   */
  handleError: (error: CheckoutError) => void;
}
