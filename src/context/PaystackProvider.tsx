import React, { createContext, useContext, useMemo } from 'react';
import type { PaystackProviderConfig } from '../types';
import { DEFAULT_CALLBACK_URL } from '../utils/url';

const DEFAULT_CONFIG: Required<
  Pick<PaystackProviderConfig, 'callbackUrl' | 'verifyDelay' | 'verifyRetries'>
> &
  PaystackProviderConfig = {
  callbackUrl: DEFAULT_CALLBACK_URL,
  verifyDelay: 2000,
  verifyRetries: 3,
};

const PaystackContext = createContext<PaystackProviderConfig>(DEFAULT_CONFIG);

export function usePaystackConfig(): PaystackProviderConfig {
  return useContext(PaystackContext);
}

interface PaystackProviderProps {
  config: PaystackProviderConfig;
  children: React.ReactNode;
}

export function PaystackProvider({ config, children }: PaystackProviderProps) {
  const merged = useMemo(
    () => ({ ...DEFAULT_CONFIG, ...config }),
    [config]
  );

  return (
    <PaystackContext.Provider value={merged}>
      {children}
    </PaystackContext.Provider>
  );
}
