import { useState, useCallback, useRef } from 'react';
import type {
  InitializedTransaction,
  CheckoutState,
  CheckoutError,
  CheckoutSuccessData,
  VerifiedTransactionData,
  UsePaystackCheckoutReturn,
  UsePaystackCheckoutOptions,
} from '../types';
import { usePaystackConfig } from '../context/PaystackProvider';
import { verifyTransaction } from '../utils/verify';
import { validateTransaction } from '../utils/url';

export function usePaystackCheckout(
  options: UsePaystackCheckoutOptions = {}
): UsePaystackCheckoutReturn & {
  currentTransaction: InitializedTransaction | null;
  handleSuccess: (data: CheckoutSuccessData) => void;
  handleCancel: () => void;
  handleError: (error: CheckoutError) => void;
} {
  const providerConfig = usePaystackConfig();
  const verifyEndpoint =
    options.verifyEndpoint || providerConfig.verifyEndpoint;
  const autoVerify = options.autoVerify ?? !!verifyEndpoint;

  // Keep callbacks in refs — prevents stale closures without forcing users to memoize
  const onSuccessRef = useRef(options.onSuccess);
  const onCancelRef = useRef(options.onCancel);
  const onErrorRef = useRef(options.onError);
  const onVerifiedRef = useRef(options.onVerified);
  const verifyEndpointRef = useRef(verifyEndpoint);
  onSuccessRef.current = options.onSuccess;
  onCancelRef.current = options.onCancel;
  onErrorRef.current = options.onError;
  onVerifiedRef.current = options.onVerified;
  verifyEndpointRef.current = verifyEndpoint;

  const [state, setState] = useState<CheckoutState>('idle');
  const [isVisible, setIsVisible] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const [error, setError] = useState<CheckoutError | null>(null);
  const [verifiedData, setVerifiedData] = useState<VerifiedTransactionData | null>(null);
  const [currentTransaction, setCurrentTransaction] =
    useState<InitializedTransaction | null>(null);
  const completedRef = useRef(false);

  const open = useCallback((transaction: InitializedTransaction) => {
    const validationError = validateTransaction(transaction);
    if (validationError) {
      const err: CheckoutError = {
        code: 'INVALID_TRANSACTION',
        message: validationError,
      };
      setError(err);
      setState('error');
      onErrorRef.current?.(err);
      return;
    }
    completedRef.current = false;
    setCurrentTransaction(transaction);
    setReference(transaction.reference);
    setError(null);
    setVerifiedData(null);
    setState('checkout');
    setIsVisible(true);
  }, []);

  const close = useCallback(() => {
    setIsVisible(false);
    if (!completedRef.current) {
      completedRef.current = true;
      setState('cancelled');
      onCancelRef.current?.();
    }
  }, []);

  const handleSuccess = useCallback(
    async (data: CheckoutSuccessData) => {
      if (completedRef.current) return;
      completedRef.current = true;

      setReference(data.reference);
      setState('success');
      setIsVisible(false);
      onSuccessRef.current?.(data);

      const endpoint = verifyEndpointRef.current;
      if (autoVerify && endpoint) {
        setState('verifying');
        try {
          const result = await verifyTransaction({
            endpoint,
            reference: data.reference,
            delay: providerConfig.verifyDelay,
            retries: providerConfig.verifyRetries,
          });
          setVerifiedData(result);
          setState(result.success ? 'success' : 'failed');
          onVerifiedRef.current?.(result);
        } catch (err) {
          const checkoutErr: CheckoutError = {
            code: 'VERIFICATION_FAILED',
            message: 'Could not verify transaction',
            originalError: err,
          };
          setError(checkoutErr);
          setState('error');
          onErrorRef.current?.(checkoutErr);
        }
      }
    },
    [autoVerify, providerConfig.verifyDelay, providerConfig.verifyRetries]
  );

  const handleCancel = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    setIsVisible(false);
    setState('cancelled');
    onCancelRef.current?.();
  }, []);

  const handleError = useCallback((err: CheckoutError) => {
    setError(err);
    setState('error');
    onErrorRef.current?.(err);
  }, []);

  return {
    state,
    open,
    close,
    reference,
    error,
    isVisible,
    verifiedData,
    currentTransaction,
    handleSuccess,
    handleCancel,
    handleError,
  };
}
