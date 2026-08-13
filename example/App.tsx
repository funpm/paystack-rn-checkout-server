import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Modal,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  PaystackProvider,
  PaystackCheckout,
  usePaystackCheckout,
  type VerifiedTransactionData,
  type CheckoutError,
} from 'paystack-rn-checkout';

// ── Config ────────────────────────────────────────────────────
// Replace with your backend URL.
// For local development on a physical device, use a tunneling tool to
// expose your server — localhost won't be reachable from a real device.
//
//   npx ngrok http 3001
//   npx cloudflared tunnel --url http://localhost:3001
//
// Android Emulator: 'localhost' refers to the emulator itself, not your
// Mac — use 10.0.2.2 (the emulator's alias for the host loopback) instead.
// iOS Simulator: 'localhost' works as-is since it shares the host's network.
const API_URL = 'http://10.0.2.2:3001';

const GREEN = '#00C853';

// ── Plan data ─────────────────────────────────────────────────
const PLANS = [
  {
    id: 'starter',
    name: 'Starter',
    price: '₦2,500',
    amount: 250000,
    description: 'Perfect for individuals',
    features: ['5 projects', '10 GB storage', 'Email support'],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '₦5,000',
    amount: 500000,
    description: 'Built for professionals',
    features: ['Unlimited projects', '100 GB storage', 'Priority support', 'API access'],
  },
] as const;

type Plan = (typeof PLANS)[number];

// ─────────────────────────────────────────────────────────────
//  PATTERN 1 — Inline state (replace screen content after payment)
//
//  checkout.state drives what the screen shows.
//  No navigation library needed — great for simple flows.
// ─────────────────────────────────────────────────────────────
function InlineStateExample() {
  const [selectedPlan, setSelectedPlan] = useState<Plan>(PLANS[1]);
  const [initializing, setInitializing] = useState(false);
  const [verifiedData, setVerifiedData] = useState<VerifiedTransactionData | null>(null);
  const [lastError, setLastError] = useState<CheckoutError | null>(null);

  const checkout = usePaystackCheckout({
    verifyEndpoint: `${API_URL}/payments/verify`,
    onSuccess: (data) => {
      console.log('[onSuccess] Checkout completed, reference:', data.reference);
      // Payment UI is done — show your "confirming..." state here.
      // Don't deliver value yet; wait for onVerified.
    },
    onVerified: (data) => {
      setVerifiedData(data);
      console.log('[onVerified] Verified:', data.status, data.reference);
      // data.success === true → payment confirmed
      // data.success === false → payment failed (status may be 'failed' or 'abandoned')
    },
    onCancel: () => {
      // User closed the checkout without paying.
      // Just reset — or show a gentle "Come back when you're ready" message.
      console.log('[onCancel] Checkout closed by user');
    },
    onError: (error) => {
      setLastError(error);
      console.error('[onError]', error.code, error.message);
    },
  });

  const handlePay = async () => {
    setInitializing(true);
    setVerifiedData(null);
    setLastError(null);
    try {
      const res = await fetch(`${API_URL}/payments/initialize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'test@example.com',
          amount: selectedPlan.amount,
          metadata: { plan: selectedPlan.id },
        }),
      });

      if (!res.ok) throw new Error(`Server responded with ${res.status}`);
      const json = await res.json();
      if (!json.status) throw new Error(json.message || 'Failed to initialize payment');

      checkout.open(json.data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setLastError({ code: 'UNKNOWN', message: msg });
    } finally {
      setInitializing(false);
    }
  };

  // ── After payment: show a result screen instead of the payment form ──
  if (verifiedData) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.resultScreen}>
          {verifiedData.success ? (
            <>
              <Text style={styles.resultIcon}>✅</Text>
              <Text style={styles.resultTitle}>Payment Confirmed</Text>
              <Text style={styles.resultSub}>
                Your {selectedPlan.name} plan is now active.
              </Text>
              <View style={styles.resultDetail}>
                <Text style={styles.resultDetailLabel}>Reference</Text>
                <Text style={styles.resultDetailValue}>{verifiedData.reference}</Text>
              </View>
              <View style={styles.resultDetail}>
                <Text style={styles.resultDetailLabel}>Amount</Text>
                <Text style={styles.resultDetailValue}>
                  ₦{(verifiedData.amount / 100).toLocaleString()}
                </Text>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.resultIcon}>❌</Text>
              <Text style={styles.resultTitle}>Payment Failed</Text>
              <Text style={styles.resultSub}>
                Status: {verifiedData.status}. No charge was made.
              </Text>
            </>
          )}
          <TouchableOpacity
            style={styles.resultReset}
            onPress={() => setVerifiedData(null)}
          >
            <Text style={styles.resultResetText}>
              {verifiedData.success ? 'Done' : 'Try Again'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ── During verification: show a loading overlay ──
  const isVerifying = checkout.state === 'verifying';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.sectionLabel}>
          <Text style={styles.sectionLabelText}>Pattern 1 · Inline screen swap</Text>
        </View>

        <View style={styles.header}>
          <View style={styles.logoCircle}>
            <Text style={styles.logoText}>P</Text>
          </View>
          <Text style={styles.headerTitle}>Choose your plan</Text>
          <Text style={styles.headerSub}>Powered by Paystack · Test mode</Text>
        </View>

        {PLANS.map((plan) => {
          const selected = selectedPlan.id === plan.id;
          return (
            <TouchableOpacity
              key={plan.id}
              style={[styles.planCard, selected && styles.planCardSelected]}
              onPress={() => setSelectedPlan(plan)}
              activeOpacity={0.8}
            >
              {selected && (
                <View style={styles.selectedPill}>
                  <Text style={styles.selectedPillText}>Selected</Text>
                </View>
              )}
              <View style={styles.planRow}>
                <View style={styles.planInfo}>
                  <Text style={[styles.planName, selected && styles.planNameSelected]}>
                    {plan.name}
                  </Text>
                  <Text style={styles.planDesc}>{plan.description}</Text>
                </View>
                <View style={styles.planPriceBlock}>
                  <Text style={[styles.planPrice, selected && styles.planPriceSelected]}>
                    {plan.price}
                  </Text>
                  <Text style={styles.planPricePer}>/mo</Text>
                </View>
              </View>
              <View style={styles.divider} />
              <View style={styles.features}>
                {plan.features.map((f) => (
                  <View key={f} style={styles.featureRow}>
                    <Text style={[styles.featureCheck, selected && styles.featureCheckSelected]}>
                      ✓
                    </Text>
                    <Text style={styles.featureText}>{f}</Text>
                  </View>
                ))}
              </View>
            </TouchableOpacity>
          );
        })}

        {lastError && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{lastError.message}</Text>
          </View>
        )}

        <TouchableOpacity
          style={[styles.payButton, (initializing || isVerifying) && styles.payButtonDisabled]}
          onPress={handlePay}
          disabled={initializing || isVerifying}
          activeOpacity={0.85}
        >
          {initializing || isVerifying ? (
            <View style={styles.payButtonLoading}>
              <ActivityIndicator color="#FFF" size="small" />
              <Text style={styles.payButtonLoadingText}>
                {isVerifying ? 'Confirming payment...' : 'Loading...'}
              </Text>
            </View>
          ) : (
            <>
              <Text style={styles.payButtonText}>Pay {selectedPlan.price}</Text>
              <Text style={styles.payButtonSub}>Secured by Paystack</Text>
            </>
          )}
        </TouchableOpacity>

        <TestCardInfo />
      </ScrollView>

      {checkout.currentTransaction && (
        <PaystackCheckout
          visible={checkout.isVisible}
          transaction={checkout.currentTransaction}
          onSuccess={checkout.handleSuccess}
          onCancel={checkout.handleCancel}
          onError={checkout.handleError}
        />
      )}
    </SafeAreaView>
  );
}

// ─────────────────────────────────────────────────────────────
//  PATTERN 2 — Modal dialog after payment
//
//  Show a custom modal/bottom sheet on success or failure.
//  The checkout WebView closes itself; you control what pops up next.
// ─────────────────────────────────────────────────────────────
function ModalDialogExample() {
  const [selectedPlan, setSelectedPlan] = useState<Plan>(PLANS[1]);
  const [initializing, setInitializing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [result, setResult] = useState<{ verified: VerifiedTransactionData } | { error: string } | null>(null);

  const checkout = usePaystackCheckout({
    verifyEndpoint: `${API_URL}/payments/verify`,
    onSuccess: () => {
      // Payment detected — open the modal immediately with a loading state.
      // Verification is still running in the background.
      setResult(null);
      setModalOpen(true);
    },
    onVerified: (data) => setResult({ verified: data }),
    onError: (error) => setResult({ error: error.message }),
  });

  const handlePay = async () => {
    setInitializing(true);
    setResult(null);
    try {
      const res = await fetch(`${API_URL}/payments/initialize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'test@example.com', amount: selectedPlan.amount }),
      });
      const json = await res.json();
      if (!json.status) throw new Error(json.message || 'Failed to initialize');
      checkout.open(json.data);
    } catch (err: unknown) {
      setResult({ error: err instanceof Error ? err.message : 'Unknown error' });
    } finally {
      setInitializing(false);
    }
  };

  const isVerifying = checkout.state === 'verifying';
  const isSuccess = result && 'verified' in result && result.verified.success;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.sectionLabel}>
          <Text style={styles.sectionLabelText}>Pattern 2 · Custom modal dialog</Text>
        </View>

        <View style={styles.header}>
          <View style={styles.logoCircle}>
            <Text style={styles.logoText}>P</Text>
          </View>
          <Text style={styles.headerTitle}>Choose your plan</Text>
          <Text style={styles.headerSub}>Powered by Paystack · Test mode</Text>
        </View>

        {PLANS.map((plan) => {
          const selected = selectedPlan.id === plan.id;
          return (
            <TouchableOpacity
              key={plan.id}
              style={[styles.planCard, selected && styles.planCardSelected]}
              onPress={() => setSelectedPlan(plan)}
              activeOpacity={0.8}
            >
              {selected && (
                <View style={styles.selectedPill}>
                  <Text style={styles.selectedPillText}>Selected</Text>
                </View>
              )}
              <View style={styles.planRow}>
                <View style={styles.planInfo}>
                  <Text style={[styles.planName, selected && styles.planNameSelected]}>
                    {plan.name}
                  </Text>
                  <Text style={styles.planDesc}>{plan.description}</Text>
                </View>
                <View style={styles.planPriceBlock}>
                  <Text style={[styles.planPrice, selected && styles.planPriceSelected]}>
                    {plan.price}
                  </Text>
                  <Text style={styles.planPricePer}>/mo</Text>
                </View>
              </View>
              <View style={styles.divider} />
              <View style={styles.features}>
                {plan.features.map((f) => (
                  <View key={f} style={styles.featureRow}>
                    <Text style={[styles.featureCheck, selected && styles.featureCheckSelected]}>
                      ✓
                    </Text>
                    <Text style={styles.featureText}>{f}</Text>
                  </View>
                ))}
              </View>
            </TouchableOpacity>
          );
        })}

        <TouchableOpacity
          style={[styles.payButton, (initializing || isVerifying) && styles.payButtonDisabled]}
          onPress={handlePay}
          disabled={initializing || isVerifying}
          activeOpacity={0.85}
        >
          {initializing || isVerifying ? (
            <View style={styles.payButtonLoading}>
              <ActivityIndicator color="#FFF" size="small" />
              <Text style={styles.payButtonLoadingText}>
                {isVerifying ? 'Confirming...' : 'Loading...'}
              </Text>
            </View>
          ) : (
            <>
              <Text style={styles.payButtonText}>Pay {selectedPlan.price}</Text>
              <Text style={styles.payButtonSub}>Secured by Paystack</Text>
            </>
          )}
        </TouchableOpacity>

        <TestCardInfo />
      </ScrollView>

      {checkout.currentTransaction && (
        <PaystackCheckout
          visible={checkout.isVisible}
          transaction={checkout.currentTransaction}
          onSuccess={checkout.handleSuccess}
          onCancel={checkout.handleCancel}
          onError={checkout.handleError}
        />
      )}

      {/* Custom result modal — entirely your own design */}
      <Modal
        visible={modalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            {!result ? (
              // Verification in progress — show loading
              <>
                <ActivityIndicator size="large" color={GREEN} style={{ marginBottom: 16 }} />
                <Text style={styles.modalTitle}>Confirming Payment</Text>
                <Text style={styles.modalSub}>Please wait while we verify your payment...</Text>
              </>
            ) : (
              // Verification complete — show result
              <>
                <Text style={styles.modalIcon}>{isSuccess ? '🎉' : '😞'}</Text>
                <Text style={styles.modalTitle}>
                  {isSuccess ? 'Payment Successful!' : 'Payment Failed'}
                </Text>
                <Text style={styles.modalSub}>
                  {isSuccess
                    ? `Your ${selectedPlan.name} plan is now active.`
                    : 'error' in result
                      ? result.error
                      : 'The payment was not successful. No charge was made.'}
                </Text>
                {isSuccess && 'verified' in result && (
                  <View style={styles.modalRef}>
                    <Text style={styles.modalRefLabel}>Reference</Text>
                    <Text style={styles.modalRefValue}>{result.verified.reference}</Text>
                  </View>
                )}
                <TouchableOpacity
                  style={[styles.modalButton, !isSuccess && styles.modalButtonSecondary]}
                  onPress={() => { setModalOpen(false); setResult(null); }}
                >
                  <Text style={styles.modalButtonText}>
                    {isSuccess ? 'Continue' : 'Try Again'}
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ─────────────────────────────────────────────────────────────
//  PATTERN 3 — Navigation (React Navigation / Expo Router)
//
//  If you use a navigation library, call navigate() inside
//  onVerified / onCancel. The SDK doesn't touch navigation —
//  it just fires callbacks.
//
//  Example (React Navigation):
//
//    onVerified: (data) => {
//      if (data.success) {
//        navigation.replace('PaymentSuccess', { reference: data.reference });
//      } else {
//        navigation.replace('PaymentFailed');
//      }
//    },
//    onCancel: () => {
//      navigation.goBack();
//    },
// ─────────────────────────────────────────────────────────────

// ── Shared: test card info ─────────────────────────────────────
function TestCardInfo() {
  return (
    <View style={styles.testCard}>
      <Text style={styles.testCardTitle}>Test Card Details</Text>
      {[
        ['Card', '4084 0841 1881 8836'],
        ['Expiry', '01/26'],
        ['CVV', '408'],
        ['PIN', '0000'],
        ['OTP', '123456'],
      ].map(([label, value]) => (
        <View key={label} style={styles.testCardRow}>
          <Text style={styles.testCardLabel}>{label}</Text>
          <Text style={styles.testCardValue}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

// ── Pattern switcher ──────────────────────────────────────────
type PatternKey = 'inline' | 'modal';
const PATTERNS: { key: PatternKey; label: string }[] = [
  { key: 'inline', label: 'Screen swap' },
  { key: 'modal', label: 'Dialog' },
];

function PatternSwitcher() {
  const [active, setActive] = useState<PatternKey>('inline');

  return (
    <View style={{ flex: 1 }}>
      <SafeAreaView style={styles.tabBar}>
        <View style={styles.tabRow}>
          {PATTERNS.map((p) => (
            <TouchableOpacity
              key={p.key}
              style={[styles.tab, active === p.key && styles.tabActive]}
              onPress={() => setActive(p.key)}
            >
              <Text style={[styles.tabText, active === p.key && styles.tabTextActive]}>
                {p.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </SafeAreaView>

      {active === 'inline' ? <InlineStateExample /> : <ModalDialogExample />}
    </View>
  );
}

// ── App root ──────────────────────────────────────────────────
export default function App() {
  return (
    <SafeAreaProvider>
      <PaystackProvider
        config={{
          verifyEndpoint: `${API_URL}/payments/verify`,
          callbackUrl: 'https://paystack-rn-checkout.localhost/callback',
          verifyDelay: 1500,
          verifyRetries: 3,
        }}
      >
        <StatusBar style="dark" />
        <PatternSwitcher />
      </PaystackProvider>
    </SafeAreaProvider>
  );
}

// ── Styles ────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F6FA',
  },
  scroll: {
    padding: 20,
    paddingBottom: 48,
  },
  sectionLabel: {
    backgroundColor: '#1A1A2E',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignSelf: 'flex-start',
    marginBottom: 16,
  },
  sectionLabelText: {
    color: '#888',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },

  // Header
  header: {
    alignItems: 'center',
    marginBottom: 28,
    marginTop: 8,
  },
  logoCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    shadowColor: GREEN,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  logoText: {
    color: '#FFF',
    fontSize: 26,
    fontWeight: '800',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1A1A2E',
    letterSpacing: -0.3,
  },
  headerSub: {
    fontSize: 13,
    color: '#999',
    marginTop: 4,
  },

  // Plan cards
  planCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: '#EBEBEB',
    position: 'relative',
  },
  planCardSelected: {
    borderColor: GREEN,
    backgroundColor: '#F2FFF7',
  },
  selectedPill: {
    position: 'absolute',
    top: 14,
    right: 14,
    backgroundColor: GREEN,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  selectedPillText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '700',
  },
  planRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  planInfo: {
    flex: 1,
  },
  planName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1A1A2E',
  },
  planNameSelected: {
    color: GREEN,
  },
  planDesc: {
    fontSize: 13,
    color: '#999',
    marginTop: 2,
  },
  planPriceBlock: {
    alignItems: 'flex-end',
    paddingRight: 36,
  },
  planPrice: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1A1A2E',
  },
  planPriceSelected: {
    color: GREEN,
  },
  planPricePer: {
    fontSize: 12,
    color: '#BBB',
  },
  divider: {
    height: 1,
    backgroundColor: '#F0F0F0',
    marginBottom: 14,
  },
  features: {
    gap: 8,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  featureCheck: {
    fontSize: 13,
    fontWeight: '700',
    color: '#CCC',
    width: 16,
  },
  featureCheckSelected: {
    color: GREEN,
  },
  featureText: {
    fontSize: 14,
    color: '#555',
  },

  // Pay button
  payButton: {
    backgroundColor: GREEN,
    borderRadius: 14,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: 16,
    shadowColor: GREEN,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 5,
  },
  payButtonDisabled: {
    opacity: 0.55,
    shadowOpacity: 0,
  },
  payButtonText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '800',
  },
  payButtonSub: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    marginTop: 2,
  },
  payButtonLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  payButtonLoadingText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
  },

  // Error banner
  errorBanner: {
    backgroundColor: '#FFEBEE',
    borderRadius: 10,
    padding: 12,
    marginTop: 8,
    marginBottom: 4,
  },
  errorBannerText: {
    color: '#C62828',
    fontSize: 13,
  },

  // Pattern 1 — Result screen
  resultScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  resultIcon: {
    fontSize: 64,
    marginBottom: 16,
  },
  resultTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#1A1A2E',
    marginBottom: 8,
    textAlign: 'center',
  },
  resultSub: {
    fontSize: 15,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },
  resultDetail: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  resultDetailLabel: {
    fontSize: 14,
    color: '#999',
  },
  resultDetailValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1A1A2E',
  },
  resultReset: {
    marginTop: 32,
    backgroundColor: GREEN,
    borderRadius: 12,
    paddingHorizontal: 40,
    paddingVertical: 14,
  },
  resultResetText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },

  // Pattern 2 — Modal dialog
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 32,
    paddingBottom: 48,
    alignItems: 'center',
  },
  modalIcon: {
    fontSize: 56,
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1A1A2E',
    marginBottom: 8,
    textAlign: 'center',
  },
  modalSub: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 20,
  },
  modalRef: {
    backgroundColor: '#F5F6FA',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  modalRefLabel: {
    fontSize: 13,
    color: '#999',
  },
  modalRefValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1A1A2E',
  },
  modalButton: {
    backgroundColor: GREEN,
    borderRadius: 12,
    paddingHorizontal: 48,
    paddingVertical: 14,
    width: '100%',
    alignItems: 'center',
  },
  modalButtonSecondary: {
    backgroundColor: '#1A1A2E',
  },
  modalButtonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },

  // Tab switcher
  tabBar: {
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EBEBEB',
  },
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 8,
    paddingBottom: 0,
  },
  tab: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  tabActive: {
    backgroundColor: '#F2FFF7',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#999',
  },
  tabTextActive: {
    color: GREEN,
  },

  // Test card
  testCard: {
    backgroundColor: '#1A1A2E',
    borderRadius: 14,
    padding: 18,
    marginTop: 24,
  },
  testCardTitle: {
    color: '#888',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 12,
  },
  testCardRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  testCardLabel: {
    color: '#666',
    fontSize: 13,
  },
  testCardValue: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
