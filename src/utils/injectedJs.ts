/**
 * Injected into the Paystack WebView to:
 * 1. Intercept postMessage events (success/close) from the checkout iframe
 * 2. Catch history-based redirects to the callback URL
 * 3. Observe DOM for cancellation text as a last-resort fallback
 */
export function getInjectedJavaScript(callbackUrl: string): string {
  return `
    (function() {
      if (window.__PAYSTACK_RN_INJECTED__) return;
      window.__PAYSTACK_RN_INJECTED__ = true;

      var CALLBACK_URL = ${JSON.stringify(callbackUrl)};

      function sendToRN(type, payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: type,
            payload: payload,
            timestamp: Date.now()
          }));
        }
      }

      // ── Layer 1: Listen for Paystack's postMessage events ──
      var PAYSTACK_ORIGINS = [
        'https://checkout.paystack.com',
        'https://paystack.com',
        'https://standard.paystack.co',
        'https://js.paystack.co',
      ];

      window.addEventListener('message', function(event) {
        try {
          // Reject messages that don't come from a known Paystack origin.
          // Without this check any iframe or redirect page can fake a success event.
          var originTrusted = event.origin && PAYSTACK_ORIGINS.some(function(o) {
            return event.origin === o || event.origin.endsWith('.paystack.com');
          });
          if (!originTrusted) return;

          var data = event.data;
          if (typeof data === 'string') {
            try { data = JSON.parse(data); } catch(e) {}
          }
          if (!data || typeof data !== 'object') return;

          if (data.event === 'close' || data.type === 'close') {
            sendToRN('PAYSTACK_CLOSE', { reason: 'user_closed' });
          }
          if (data.event === 'success' || data.type === 'success') {
            sendToRN('PAYSTACK_SUCCESS', {
              reference: data.reference || data.trxref || (data.data && data.data.reference),
              status: 'success',
              transactionId: data.id || (data.data && data.data.id)
            });
          }
          if (data.event === 'payment.success') {
            sendToRN('PAYSTACK_SUCCESS', {
              reference: data.data && data.data.reference,
              status: 'success',
              transactionId: data.data && data.data.id
            });
          }
        } catch(e) {
          sendToRN('PAYSTACK_ERROR', { message: e.message });
        }
      }, true);

      // ── Layer 2: Intercept history-based navigation to callback URL ──
      var originalPushState = history.pushState;
      history.pushState = function() {
        originalPushState.apply(history, arguments);
        checkForCallback(arguments[2]);
      };
      var originalReplaceState = history.replaceState;
      history.replaceState = function() {
        originalReplaceState.apply(history, arguments);
        checkForCallback(arguments[2]);
      };

      function checkForCallback(url) {
        if (url && typeof url === 'string' && url.indexOf(CALLBACK_URL) !== -1) {
          var params = parseQuery(url);
          sendToRN('PAYSTACK_REDIRECT', {
            reference: params.trxref || params.reference,
            status: params.status || 'success',
            url: url
          });
        }
      }

      function parseQuery(url) {
        var params = {};
        var query = url.split('?')[1];
        if (!query) return params;
        query.split('#')[0].split('&').forEach(function(pair) {
          var parts = pair.split('=');
          params[decodeURIComponent(parts[0])] = decodeURIComponent(parts[1] || '');
        });
        return params;
      }

      // ── Layer 3: DOM observer for cancellation text ──
      var observer = new MutationObserver(function(mutations) {
        mutations.forEach(function(mutation) {
          mutation.addedNodes.forEach(function(node) {
            if (node.nodeType === 1) {
              var text = (node.textContent || '').toLowerCase();
              if (text.includes('transaction was not completed') ||
                  text.includes('transaction cancelled')) {
                sendToRN('PAYSTACK_CLOSE', { reason: 'user_closed' });
              }
            }
          });
        });
      });
      observer.observe(document.body, { childList: true, subtree: true });

      sendToRN('PAYSTACK_READY', { timestamp: Date.now() });

      true; // Required for Android WebView
    })();
  `;
}
