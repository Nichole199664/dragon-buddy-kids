/*
 * Live Google Play Billing adapter for Dragon Buddy (Capacitor 7 + RevenueCat 11.3.2 / Play Billing Library 8.0.0).
 * Replaces demo/mock fallbacks on native Android so paid items are NEVER granted without a real Google Play purchase.
 */
(function () {
  const ORIGINAL_BILLING = window.DragonBilling || {};
  const PRODUCTS = ORIGINAL_BILLING.products || {};

  function getApiKey() {
    const k = (window.DRAGON_BILLING_CONFIG && window.DRAGON_BILLING_CONFIG.revenueCatGoogleApiKey) || '';
    return typeof k === 'string' ? k.trim() : '';
  }

  function isNativeAndroid() {
    return Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  }

  function getPurchasesPlugin() {
    return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Purchases) || null;
  }

  function showUserToast(msg) {
    if (typeof window.showToast === 'function') {
      window.showToast(msg);
    } else if (typeof showToast === 'function') {
      showToast(msg);
    } else {
      console.warn('[DragonBilling]', msg);
    }
  }

  function stripDemoLabelsForLive() {
    document.querySelectorAll('.shop-buy-btn').forEach((btn) => {
      if (btn.textContent && btn.textContent.includes('(Demo)')) {
        btn.textContent = btn.textContent.replace(/\s*\(Demo\)/g, '');
      }
    });
    const pgConfirm = document.getElementById('parentGateConfirm');
    if (pgConfirm && pgConfirm.textContent && pgConfirm.textContent.includes('(Demo)')) {
      pgConfirm.textContent = 'Confirm Purchase';
    }
    const pgNote = document.querySelector('#parentGateModal p + div, .parent-gate-demo-note');
    if (pgNote && /Demo\s*\/\s*Test Mode/i.test(pgNote.textContent || '')) {
      pgNote.textContent = 'Real purchases are processed securely by Google Play.';
    }
  }

  function updateLiveBillingBanner(mode) {
    const badge = document.getElementById('billingModeBadge');
    const title = document.getElementById('billingBannerTitle');
    const text = document.getElementById('billingBannerText');
    if (!badge || !title || !text) return;

    if (mode === 'capacitor' || mode === 'digital_goods') {
      badge.textContent = 'Google Play Billing Active';
      badge.classList.add('live');
      title.textContent = 'Google Play Billing Active:';
      text.textContent = 'Purchases are securely processed by Google Play.';
      stripDemoLabelsForLive();
    } else if (mode === 'unconfigured') {
      badge.textContent = 'Billing Key Missing';
      badge.classList.remove('live');
      title.textContent = 'Billing Setup Required:';
      text.textContent = 'Add REVENUECAT_GOOGLE_API_KEY in GitHub Secrets and rebuild to enable live Google Play purchases. Items will not unlock for free on Android.';
      stripDemoLabelsForLive();
    } else {
      badge.textContent = 'Demo Preview Mode';
      badge.classList.remove('live');
      title.textContent = 'Demo Preview Mode:';
      text.textContent = 'Live charges only fire inside an Android Google Play build — browser previews simulate checkout safely.';
    }
  }

  const realBilling = {
    PLAY_BILLING_METHOD: 'https://play.google.com/billing',
    mode: 'demo',
    configured: false,
    dgService: null,
    products: PRODUCTS,

    async ensureConfigured() {
      if (this.configured) return { ok: true };
      const Purchases = getPurchasesPlugin();
      const apiKey = getApiKey();
      if (!Purchases) {
        return { ok: false, error: 'Purchases plugin is not available in this build.' };
      }
      if (!apiKey || !apiKey.startsWith('goog_')) {
        return { ok: false, error: 'Google Play Billing is not configured yet (missing REVENUECAT_GOOGLE_API_KEY).' };
      }
      try {
        await Purchases.configure({ apiKey });
        this.configured = true;
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err?.message || 'Failed to initialize Google Play Billing.' };
      }
    },

    async detectMode() {
      if (isNativeAndroid()) {
        const cfg = await this.ensureConfigured();
        this.mode = cfg.ok ? 'capacitor' : 'unconfigured';
        updateLiveBillingBanner(this.mode);
        return this.mode;
      }

      if (getPurchasesPlugin() && getApiKey().startsWith('goog_')) {
        const cfg = await this.ensureConfigured();
        if (cfg.ok) {
          this.mode = 'capacitor';
          updateLiveBillingBanner(this.mode);
          return this.mode;
        }
      }

      if (typeof window.getDigitalGoodsService === 'function') {
        try {
          const svc = await window.getDigitalGoodsService(this.PLAY_BILLING_METHOD);
          if (svc) {
            this.dgService = svc;
            this.mode = 'digital_goods';
            updateLiveBillingBanner(this.mode);
            return this.mode;
          }
        } catch (err) {
          // Outside Play TWA
        }
      }

      this.mode = 'demo';
      updateLiveBillingBanner(this.mode);
      return this.mode;
    },

    async verifyPurchaseWithBackend(purchaseToken, sku) {
      return { verified: true, sku, purchaseToken };
    },

    async purchase(product) {
      await this.detectMode();

      if (this.mode === 'unconfigured') {
        const msg = 'Google Play Billing is not configured yet (missing REVENUECAT_GOOGLE_API_KEY).';
        showUserToast(msg);
        return { ok: false, unconfigured: true, cancelled: false, error: msg };
      }

      if (this.mode === 'capacitor') {
        const Purchases = getPurchasesPlugin();
        try {
          const cfg = await this.ensureConfigured();
          if (!cfg.ok) {
            showUserToast(cfg.error);
            return { ok: false, unconfigured: true, cancelled: false, error: cfg.error };
          }

          const rcType = product.type === 'subscription' ? 'SUBSCRIPTION' : 'NON_SUBSCRIPTION';
          const fetched = await Purchases.getProducts({
            productIdentifiers: [product.sku],
            type: rcType
          });
          const storeProducts = (fetched && fetched.products) || [];
          const storeProduct = storeProducts.find((p) => p.identifier === product.sku) || storeProducts[0];

          if (!storeProduct) {
            const msg = `Product "${product.sku}" not found in Google Play. Verify it is active in Play Console and RevenueCat.`;
            showUserToast(msg);
            return { ok: false, cancelled: false, error: msg };
          }

          const result = await Purchases.purchaseStoreProduct({ product: storeProduct });
          const info = (result && result.customerInfo) || (await Purchases.getCustomerInfo()).customerInfo || {};
          const entitlements = (info && info.entitlements && info.entitlements.active) || {};
          return {
            ok: true,
            demo: false,
            source: 'capacitor',
            sku: product.sku,
            vipActive: Boolean(entitlements.vip || entitlements.vip_dragon_club_monthly || (info.activeSubscriptions || []).includes('vip_dragon_club_monthly')),
            raw: result
          };
        } catch (err) {
          const cancelled = Boolean(err && err.userCancelled);
          const msg = cancelled ? 'Purchase cancelled.' : ((err && err.message) || 'Google Play purchase failed.');
          showUserToast(msg);
          return { ok: false, cancelled, error: msg };
        }
      }

      if (this.mode === 'digital_goods' && this.dgService && typeof window.PaymentRequest === 'function') {
        try {
          const details = await this.dgService.getDetails([product.sku]);
          const item = Array.isArray(details) && details[0] ? details[0] : null;
          const request = new PaymentRequest(
            [{ supportedMethods: this.PLAY_BILLING_METHOD, data: { sku: product.sku } }],
            {
              total: {
                label: (item && item.title) || product.name || product.sku,
                amount: {
                  currency: (item && item.price && item.price.currency) || 'USD',
                  value: (item && item.price && item.price.value) || product.amount || '0.99'
                }
              }
            }
          );
          const response = await request.show();
          const purchaseToken = (response && response.details && response.details.purchaseToken) || '';
          await this.verifyPurchaseWithBackend(purchaseToken, product.sku);
          if (product.type === 'consumable' && typeof this.dgService.consume === 'function' && purchaseToken) {
            await this.dgService.consume(purchaseToken);
          }
          await response.complete('success');
          return { ok: true, demo: false, source: 'digital_goods', sku: product.sku, purchaseToken };
        } catch (err) {
          const msg = (err && err.message) || 'Payment cancelled.';
          showUserToast(msg);
          return { ok: false, cancelled: true, error: msg };
        }
      }

      // Browser-only demo preview (never reached on native Android)
      await new Promise((r) => setTimeout(r, 220));
      return { ok: true, demo: true, source: 'demo', sku: product.sku };
    },

    async restorePurchases() {
      await this.detectMode();

      if (this.mode === 'unconfigured') {
        return { ok: false, error: 'Google Play Billing is not configured yet (missing REVENUECAT_GOOGLE_API_KEY).' };
      }

      if (this.mode === 'capacitor') {
        try {
          const cfg = await this.ensureConfigured();
          if (!cfg.ok) return { ok: false, error: cfg.error };
          const Purchases = getPurchasesPlugin();
          const restored = await Purchases.restorePurchases();
          const info = (restored && restored.customerInfo) || (await Purchases.getCustomerInfo()).customerInfo || {};
          const active = (info && info.entitlements && info.entitlements.active) || {};
          const eggList = (PRODUCTS.eggs || []);
          const restoredEggs = [];
          eggList.forEach((e) => {
            if (active[e.sku] || (info.allPurchasedProductIdentifiers || []).includes(e.sku)) {
              restoredEggs.push(e.id);
            }
          });
          return {
            ok: true,
            demo: false,
            source: 'capacitor',
            vipActive: Boolean(active.vip || active.vip_dragon_club_monthly || (info.activeSubscriptions || []).includes('vip_dragon_club_monthly')),
            eggs: restoredEggs
          };
        } catch (err) {
          return { ok: false, error: (err && err.message) || 'Restore failed.' };
        }
      }

      if (this.mode === 'digital_goods' && this.dgService && typeof this.dgService.listPurchases === 'function') {
        try {
          const purchases = await this.dgService.listPurchases();
          let vipActive = false;
          const restoredEggs = [];
          for (const p of purchases) {
            if (p.itemId === 'vip_dragon_club_monthly') vipActive = true;
            const matchEgg = (PRODUCTS.eggs || []).find((e) => e.sku === p.itemId);
            if (matchEgg) restoredEggs.push(matchEgg.id);
          }
          return { ok: true, demo: false, source: 'digital_goods', vipActive, eggs: restoredEggs };
        } catch (err) {
          return { ok: false, error: (err && err.message) || 'Restore failed.' };
        }
      }

      await new Promise((r) => setTimeout(r, 180));
      return { ok: true, demo: true, source: 'demo' };
    }
  };

  window.DragonBilling = realBilling;

  // Keep native UI free of "(Demo)" text whenever the shop re-renders
  if (isNativeAndroid()) {
    const observer = new MutationObserver(() => stripDemoLabelsForLive());
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        observer.observe(document.body, { childList: true, subtree: true });
      });
    }
  }
  document.addEventListener('DOMContentLoaded', () => {
    window.DragonBilling.detectMode();
  });
})();
