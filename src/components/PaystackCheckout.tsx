import React, { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import {
  Modal,
  View,
  TouchableOpacity,
  Text,
  StyleSheet,
  ActivityIndicator,
  Platform,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { WebViewNavigation, WebViewMessageEvent, WebViewProps } from 'react-native-webview';
import type {
  PaystackCheckoutConfig,
  CheckoutSuccessData,
  CheckoutError,
} from '../types';
import { usePaystackConfig } from '../context/PaystackProvider';
import {
  detectSuccessRedirect,
  detectCancelRedirect,
  buildCheckoutUrl,
  validateTransaction,
  getUrlOrigin,
  DEFAULT_CALLBACK_URL,
} from '../utils/url';
import { getInjectedJavaScript } from '../utils/injectedJs';
import { verifyTransaction } from '../utils/verify';

interface PaystackCheckoutProps extends PaystackCheckoutConfig {
  /** Controls whether the checkout modal is open. */
  visible: boolean;
  /** Additional styles applied to the modal container. */
  containerStyle?: object;
  /**
   * Render a custom close button.
   * The `onClose` argument dismisses the checkout when called.
   *
   * @example
   * renderCloseButton={(onClose) => (
   *   <TouchableOpacity onPress={onClose}>
   *     <Icon name="arrow-left" />
   *   </TouchableOpacity>
   * )}
   */
  renderCloseButton?: (onClose: () => void) => React.ReactNode;
  /**
   * Render a custom loading state while the checkout page is loading.
   *
   * @example
   * renderLoading={() => <MySpinner />}
   */
  renderLoading?: () => React.ReactNode;
  /**
   * Render a custom error state when the checkout fails to load.
   * The `onRetry` argument reloads the WebView.
   *
   * @example
   * renderError={(error, onRetry) => (
   *   <View>
   *     <Text>{error.message}</Text>
   *     <Button title="Retry" onPress={onRetry} />
   *   </View>
   * )}
   */
  renderError?: (error: CheckoutError, onRetry: () => void) => React.ReactNode;
  /**
   * Whether to show the default close (✕) button in the header.
   * Set to `false` if you provide `renderCloseButton`.
   * @default true
   */
  showCloseButton?: boolean;
  /**
   * Automatically dismiss the modal after a successful payment.
   * When `true`, fires `onCancel` with `reason: 'auto_closed'` after `autoCloseDelay` ms.
   * Your `onCancel` handler should check `reason` and call `setVisible(false)`.
   * @default false
   */
  autoClose?: boolean;
  /**
   * Milliseconds to wait after success before auto-closing.
   * Only applies when `autoClose` is `true`.
   * @default 1500
   */
  autoCloseDelay?: number;
  /**
   * Overrides for the underlying `<WebView />` props (e.g. `domStorageEnabled`,
   * `cacheEnabled`, `thirdPartyCookiesEnabled`, `sharedCookiesEnabled`).
   *
   * The SDK ships defaults that are required for Paystack's checkout page to
   * render and for 3-D Secure / bank OTP redirects to complete — only use this
   * if you've confirmed a different value is needed for your case.
   *
   * Core props wired internally (`ref`, `source`, `onNavigationStateChange`,
   * `onMessage`, `onError`, `onHttpError`, `onLoadEnd`, `injectedJavaScript`)
   * cannot be overridden this way, since doing so would break success/cancel
   * detection.
   *
   * @example
   * webViewProps={{ thirdPartyCookiesEnabled: false }}
   */
  webViewProps?: Partial<WebViewProps>;
}

export function PaystackCheckout({
  visible,
  transaction,
  onSuccess,
  onCancel,
  onError,
  onNavigationChange,
  onVerified,
  verifyEndpoint: propVerifyEndpoint,
  verifyDelay: propVerifyDelay,
  verifyRetries: propVerifyRetries,
  callbackUrl: propCallbackUrl,
  containerStyle,
  renderCloseButton,
  renderLoading,
  renderError,
  showCloseButton = true,
  autoClose = false,
  autoCloseDelay = 1500,
  webViewProps,
}: PaystackCheckoutProps) {
  const providerConfig = usePaystackConfig();
  const callbackUrl =
    propCallbackUrl || providerConfig.callbackUrl || DEFAULT_CALLBACK_URL;
  const verifyEndpoint = propVerifyEndpoint || providerConfig.verifyEndpoint;
  const verifyDelay = propVerifyDelay ?? providerConfig.verifyDelay ?? 2000;
  const verifyRetries = propVerifyRetries ?? providerConfig.verifyRetries ?? 3;

  // The WebView's own origin whitelist gate runs before our navigation-based
  // success detection — if callbackUrl's origin isn't whitelisted, the
  // redirect never reaches handleNavigationChange. Instead react-native-webview
  // treats it as a blocked navigation and opens it in an external browser.
  const originWhitelist = useMemo(() => {
    const base = ['https://*.paystack.com', 'https://paystack.com'];
    const callbackOrigin = getUrlOrigin(callbackUrl);
    return callbackOrigin ? [...base, callbackOrigin] : base;
  }, [callbackUrl]);

  const webViewRef = useRef<WebView>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<CheckoutError | null>(null);
  const hasCompletedRef = useRef(false);

  useEffect(() => {
    if (visible) {
      setIsLoading(true);
      setError(null);
      hasCompletedRef.current = false;
    }
  }, [visible]);

  const validationError = transaction
    ? validateTransaction(transaction)
    : 'No transaction provided';

  const checkoutUrl =
    transaction?.authorization_url ||
    (transaction?.access_code
      ? buildCheckoutUrl(transaction.access_code)
      : '');

  // ── Keep latest callbacks in refs so memoized handlers never go stale ──
  const onSuccessRef = useRef(onSuccess);
  const onCancelRef = useRef(onCancel);
  const onErrorRef = useRef(onError);
  const onVerifiedRef = useRef(onVerified);
  onSuccessRef.current = onSuccess;
  onCancelRef.current = onCancel;
  onErrorRef.current = onError;
  onVerifiedRef.current = onVerified;

  const handleSuccess = useCallback(
    async (data: CheckoutSuccessData) => {
      if (hasCompletedRef.current) return;
      hasCompletedRef.current = true;

      onSuccessRef.current(data);

      if (verifyEndpoint && onVerifiedRef.current) {
        try {
          const result = await verifyTransaction({
            endpoint: verifyEndpoint,
            reference: data.reference,
            delay: verifyDelay,
            retries: verifyRetries,
          });
          onVerifiedRef.current(result);
        } catch (err) {
          onErrorRef.current?.({
            code: 'VERIFICATION_FAILED',
            message: 'Transaction verification failed after payment',
            originalError: err,
          });
        }
      }

      if (autoClose) {
        setTimeout(() => {
          onCancelRef.current({ reference: data.reference, reason: 'auto_closed' });
        }, autoCloseDelay);
      }
    },
    [verifyEndpoint, verifyDelay, verifyRetries, autoClose, autoCloseDelay]
  );

  const handleCancel = useCallback(() => {
    if (hasCompletedRef.current) return;
    hasCompletedRef.current = true;
    onCancelRef.current({
      reference: transaction?.reference || '',
      reason: 'user_closed',
    });
  }, [transaction?.reference]);

  const handleNavigationChange = useCallback(
    (navState: WebViewNavigation) => {
      const { url } = navState;
      onNavigationChange?.(url);

      const successData = detectSuccessRedirect(url, callbackUrl);
      if (successData) {
        handleSuccess(successData);
        return;
      }
      if (detectCancelRedirect(url)) {
        handleCancel();
      }
    },
    [callbackUrl, handleSuccess, handleCancel, onNavigationChange]
  );

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const message = JSON.parse(event.nativeEvent.data);
        switch (message.type) {
          case 'PAYSTACK_SUCCESS':
          case 'PAYSTACK_REDIRECT':
            handleSuccess({
              reference:
                message.payload?.reference || transaction?.reference || '',
              status: message.payload?.status || 'success',
              transactionId: message.payload?.transactionId,
              redirectUrl: message.payload?.url,
            });
            break;
          case 'PAYSTACK_CLOSE':
            handleCancel();
            break;
          case 'PAYSTACK_READY':
            setIsLoading(false);
            break;
          case 'PAYSTACK_ERROR':
            onErrorRef.current?.({
              code: 'WEBVIEW_ERROR',
              message: message.payload?.message || 'Unknown WebView error',
            });
            break;
        }
      } catch {
        // Non-JSON message — ignore
      }
    },
    [handleSuccess, handleCancel, transaction?.reference]
  );

  const handleWebViewError = useCallback(
    (syntheticEvent: { nativeEvent: { description: string } }) => {
      const err: CheckoutError = {
        code: 'WEBVIEW_ERROR',
        message: syntheticEvent.nativeEvent.description || 'WebView failed to load',
      };
      setError(err);
      onErrorRef.current?.(err);
    },
    []
  );

  const handleRetry = useCallback(() => {
    setError(null);
    setIsLoading(true);
    webViewRef.current?.reload();
  }, []);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleCancel}
      statusBarTranslucent
    >
      <SafeAreaView style={[styles.container, containerStyle]}>
        <StatusBar barStyle="dark-content" />

        {showCloseButton && (
          <View style={styles.header}>
            {renderCloseButton ? (
              renderCloseButton(handleCancel)
            ) : (
              <TouchableOpacity
                onPress={handleCancel}
                style={styles.closeButton}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            )}
            <Text style={styles.headerTitle}>Complete Payment</Text>
            <View style={styles.headerSpacer} />
          </View>
        )}

        {validationError ? (
          <View style={styles.errorContainer}>
            {renderError ? (
              renderError({ code: 'INVALID_TRANSACTION', message: validationError }, handleRetry)
            ) : (
              <>
                <Text style={styles.errorEmoji}>⚠️</Text>
                <Text style={styles.errorText}>{validationError}</Text>
              </>
            )}
          </View>
        ) : error ? (
          <View style={styles.errorContainer}>
            {renderError ? (
              renderError(error, handleRetry)
            ) : (
              <>
                <Text style={styles.errorEmoji}>😵</Text>
                <Text style={styles.errorText}>{error.message}</Text>
                <TouchableOpacity onPress={handleRetry} style={styles.retryButton}>
                  <Text style={styles.retryText}>Try Again</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        ) : (
          <>
            <WebView
              ref={webViewRef}
              source={{ uri: checkoutUrl }}
              style={styles.webview}
              javaScriptEnabled
              // Paystack's checkout page is a modern SPA that reads/writes
              // localStorage during its own boot sequence and relies on
              // cookies for the 3-D Secure / bank OTP redirect step — disabling
              // any of these causes a silent JS error that leaves the page blank.
              domStorageEnabled
              cacheEnabled
              thirdPartyCookiesEnabled
              sharedCookiesEnabled
              startInLoadingState
              originWhitelist={originWhitelist}
              mixedContentMode="never"
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              scalesPageToFit={Platform.OS === 'android'}
              userAgent={
                Platform.OS === 'android'
                  ? 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
                  : undefined
              }
              {...webViewProps}
              onNavigationStateChange={handleNavigationChange}
              onMessage={handleMessage}
              onError={handleWebViewError}
              onHttpError={(syntheticEvent: { nativeEvent: { statusCode: number } }) => {
                const { statusCode } = syntheticEvent.nativeEvent;
                if (statusCode >= 400) {
                  handleWebViewError({
                    nativeEvent: { description: `HTTP Error ${statusCode}` },
                  });
                }
              }}
              onLoadEnd={() => setIsLoading(false)}
              injectedJavaScript={getInjectedJavaScript(callbackUrl)}
            />
            {isLoading && (
              <View style={styles.loadingOverlay}>
                {renderLoading ? (
                  renderLoading()
                ) : (
                  <>
                    <ActivityIndicator size="large" color="#00C853" />
                    <Text style={styles.loadingText}>Loading secure checkout...</Text>
                  </>
                )}
              </View>
            )}
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E0E0',
    backgroundColor: '#FFFFFF',
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F5F5F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 16,
    color: '#333',
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  headerSpacer: {
    width: 32,
  },
  webview: {
    flex: 1,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.97)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#666',
  },
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  errorEmoji: {
    fontSize: 48,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    lineHeight: 24,
  },
  retryButton: {
    marginTop: 20,
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: '#00C853',
    borderRadius: 8,
  },
  retryText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
