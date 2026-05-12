// ─────────────────────────────────────────────────────────
// Example Backend — Node.js + Express
// Handles: initialization, verification, and webhooks
// ─────────────────────────────────────────────────────────

try { require('dotenv').config(); } catch {} // optional — falls back to env vars

const express = require('express');
const crypto = require('crypto');
const app = express();

// ── CORS — restrict to your app's origin in production ──
// Replace DEV_ORIGIN with your actual frontend/app origin.
const DEV_ORIGIN = process.env.ALLOWED_ORIGIN || 'http://localhost:8081';
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', DEV_ORIGIN);
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

// ── Config ──────────────────────────────────

const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY;

if (!PAYSTACK_SECRET_KEY) {
  console.error('\n❌  PAYSTACK_SECRET_KEY is not set.');
  console.error('    Copy .env.example → .env and add your test secret key.\n');
  process.exit(1);
}
const PAYSTACK_BASE_URL = 'https://api.paystack.co';
const WEBHOOK_SECRET = PAYSTACK_SECRET_KEY; // Paystack uses your secret key to sign webhooks

// For the mobile app — this is the URL the SDK will intercept
// It never actually loads; the WebView catches it before navigation
const CALLBACK_URL = 'https://paystack-rn-checkout.localhost/callback';

// ── Webhook route must be defined BEFORE express.json() ──
// express.json() parses the body, and JSON.stringify(req.body) may not
// reproduce the exact byte sequence Paystack signed (key order, whitespace).
// Using express.raw() here preserves the original bytes for HMAC verification.
app.post(
  '/payments/webhook',
  express.raw({ type: 'application/json' }),
  (req, res) => {
    try {
      const rawBody = req.body; // Buffer
      const hash = crypto
        .createHmac('sha512', WEBHOOK_SECRET)
        .update(rawBody)
        .digest('hex');

      if (hash !== req.headers['x-paystack-signature']) {
        console.warn('Invalid webhook signature');
        return res.sendStatus(400);
      }

      const event = JSON.parse(rawBody.toString());

      console.log(`Webhook received: ${event.event}`);

      switch (event.event) {
        case 'charge.success': {
          const tx = event.data;
          console.log(`Payment successful: ${tx.reference} — ₦${tx.amount / 100}`);

          // ── IMPORTANT: Deliver value here via webhooks, not via onSuccess ──
          // 1. Verify the amount matches what you stored at initialization
          //    (prevents underpayment attacks — someone paying ₦1 for a ₦10,000 item)
          // const expected = await db.transactions.getAmount(tx.reference);
          // if (tx.amount !== expected) { /* reject */ }
          //
          // 2. Mark the order as paid, grant access, send receipt, etc.
          // await db.transactions.update(tx.reference, { status: 'success' });
          // await orderService.fulfill(tx.reference);
          // await emailService.sendReceipt(tx.customer.email, tx);

          break;
        }

        case 'charge.failed': {
          const tx = event.data;
          console.log(`Payment failed: ${tx.reference}`);
          // await db.transactions.update(tx.reference, { status: 'failed' });
          break;
        }

        case 'transfer.success':
        case 'transfer.failed':
        case 'transfer.reversed':
          break;

        default:
          console.log(`Unhandled event: ${event.event}`);
      }

      // Always return 200 quickly — Paystack retries on non-200
      return res.sendStatus(200);
    } catch (error) {
      console.error('Webhook error:', error);
      return res.sendStatus(500);
    }
  }
);

app.use(express.json());

// ─────────────────────────────────────────────
// POST /payments/initialize
// Called by your mobile app before opening the checkout
// ─────────────────────────────────────────────

app.post('/payments/initialize', async (req, res) => {
  try {
    const { email, amount, currency, metadata, reference } = req.body;

    // Validate
    if (!email || !amount) {
      return res.status(400).json({
        status: false,
        message: 'email and amount are required',
      });
    }

    // Generate a reference if not provided
    const txReference =
      reference || `txn_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    // Initialize on Paystack
    const response = await fetch(`${PAYSTACK_BASE_URL}/transaction/initialize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        amount, // In subunit (kobo for NGN, pesewas for GHS, etc.)
        currency: currency || 'NGN',
        reference: txReference,
        callback_url: CALLBACK_URL,
        metadata: {
          ...metadata,
          // Add any app-specific metadata
          source: 'mobile_app',
          cancel_action: 'https://paystack-rn-checkout.localhost/cancel',
        },
        // Optional: restrict channels
        // channels: ['card', 'bank', 'bank_transfer'],
      }),
    });

    const data = await response.json();

    if (!data.status) {
      return res.status(400).json({
        status: false,
        message: data.message || 'Failed to initialize transaction',
      });
    }

    // Save to your database
    // await db.transactions.create({
    //   reference: data.data.reference,
    //   access_code: data.data.access_code,
    //   amount,
    //   email,
    //   status: 'pending',
    // });

    // Return what the mobile SDK needs
    return res.json({
      status: true,
      message: 'Transaction initialized',
      data: {
        access_code: data.data.access_code,
        authorization_url: data.data.authorization_url,
        reference: data.data.reference,
      },
    });
  } catch (error) {
    console.error('Initialize error:', error);
    return res.status(500).json({
      status: false,
      message: 'Server error initializing transaction',
    });
  }
});

// ─────────────────────────────────────────────
// GET /payments/verify?reference=xxx
// Called by the SDK after successful checkout
// Also useful for manual verification
// ─────────────────────────────────────────────

app.get('/payments/verify', async (req, res) => {
  try {
    const { reference } = req.query;

    if (!reference) {
      return res.status(400).json({
        status: false,
        message: 'reference is required',
      });
    }

    const response = await fetch(
      `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
        },
      }
    );

    const data = await response.json();

    if (!data.status) {
      return res.status(400).json({
        status: false,
        message: data.message || 'Verification failed',
      });
    }

    const tx = data.data;

    // ── CRITICAL: Always verify the amount matches what you stored ──
    // Without this check a malicious user can pay any amount (e.g. ₦1) and
    // still receive a "success" response for a higher-priced item.
    //
    // Uncomment and implement before going to production:
    // const expectedAmount = await db.transactions.getAmount(reference);
    // if (!expectedAmount || tx.amount !== expectedAmount) {
    //   return res.status(400).json({
    //     status: false,
    //     message: 'Amount mismatch — possible underpayment attack',
    //   });
    // }

    // Update your database
    // await db.transactions.update(reference, {
    //   status: tx.status,
    //   paid_at: tx.paid_at,
    //   channel: tx.channel,
    //   gateway_response: tx.gateway_response,
    //   ip_address: tx.ip_address,
    //   authorization: tx.authorization,
    // });

    return res.json({
      status: true,
      message: 'Transaction verified',
      data: {
        status: tx.status,
        reference: tx.reference,
        amount: tx.amount,
        currency: tx.currency,
        channel: tx.channel,
        paid_at: tx.paid_at,
        gateway_response: tx.gateway_response,
        customer: tx.customer,
        authorization: tx.authorization,
      },
    });
  } catch (error) {
    console.error('Verify error:', error);
    return res.status(500).json({
      status: false,
      message: 'Server error verifying transaction',
    });
  }
});

// ─────────────────────────────────────────────
// Start server
// ─────────────────────────────────────────────

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`\n🚀  Paystack server running on http://localhost:${PORT}`);
  console.log(`    POST /payments/initialize`);
  console.log(`    GET  /payments/verify?reference=xxx`);
  console.log(`    POST /payments/webhook\n`);
});
