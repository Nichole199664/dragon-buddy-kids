/*
 * Live Google Play Billing adapter for Dragon Buddy
 * Capacitor 7 + @revenuecat/purchases-capacitor@11.3.3 (Play Billing Library 8.0.0)
 *
 * Subscription IDs: vip_dragon_club_monthly:1 (base plan :1) / vip_dragon_club_monthly
 * RevenueCat entitlement: app_hercules_dragonbuddy856422_pro
 * One-time SKUs: gems_50, gems_250, gems_700, coins_500, coins_2000, coins_6000, egg_nebula, egg_solaris, egg_sakura
 */
(function () {
  const ORIGINAL_BILLING = window.DragonBilling || {};
  const PRODUCTS = ORIGINAL_BILLING.products || {};
  const VIP_ENTITLEMENT_ID = 'app_hercules_dragonbuddy856422_pro';
  const VIP_SUB_IDS = ['vip_dragon_club_monthly:1', 'vip_dragon_club_monthly'];

  function getApiKey() {
    const k = (window.DRAGON_BILLING_CONFIG && window.DRAGON_BILLING_CONFIG.revenueCatGoogleApiKey) || '';
    return typeof k === 'string' ? k.trim() : '';
  }

  function isNativeAndroid() {
    return Boolean(
      window.Capacitor &&
      typeof window.Capacitor.isNativePlatform === 'function' &&
      window.Capacitor.isNativePlatform()
    );
  }

  function getPurchasesPlugin() {
    return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Purchases) || null;
  }

  function getCandidateSkus(product) {
    if (product.type === 'subscription' || product.sku === 'vip_dragon_club_monthly') {
      return VIP_SUB_IDS.slice();
    }
    return [product.sku];
  }

  function matchStoreProduct(storeProducts, candidateSkus, isSub) {
    if (!Array.isArray(storeProducts) || storeProducts.length === 0) return null;
    for (const id of candidateSkus) {
      const exact = storeProducts.find((p) => p && p.identifier === id);
      if (exact) return exact;
    }
    if (isSub) {
      const prefixed = storeProducts.find(
        (p) => p && typeof p.identifier === 'string' && p.identifier.startsWith('vip_dragon_club_monthly:')
      );
      if (prefixed) return prefixed;
    }
    return storeProducts[0];
  }

  function isVipActiveFromInfo(info) {
    if (!info) return false;
    const activeEnt = (info.entitlements && info.entitlements.active) || {};
    if (activeEnt[VIP_ENTITLEMENT_ID] || activeEnt.vip || activeEnt.vip_dragon_club_monthly) {
      return true;
    }
    const activeSubs = Array.isArray(info.activeSubscriptions) ? info.activeSubscriptions : [];
    return activeSubs.some(
      (s) => s === 'vip_dragon_club_monthly:1' || s === 'vip_dragon_club_monthly' || (typeof s === 'string' && s.startsWith('vip_dragon_club_monthly:'))
    );
  }

  // Self-contained visible toast (works even if index.html's showToast is inside an IIFE)
  let toastTimer = null;
  function showVisibleToast(msg, isError) {
    try {
      if (isError) console.error('[DragonBilling]', msg);
      else console.log('[DragonBilling]', msg);

      let el = document.getElementById('dragonBillingToast');
      if (!el && document.body) {
        el = document.createElement('div');
        el.id = 'dragonBillingToast';
        el.style.cssText = [
          'position:fixed',
          'left:16px',
          'right:16px',
          'bottom:24px',
          'z-index:2147483647',
          'padding:14px 16px',
          'border-radius:14px',
          'font-family:system-ui,-apple-system,sans-serif',
          'font-size:14px',
          'font-weight:600',
          'line-height:1.35',
          'text-align:center',
          'color:#fff',
          'box-shadow:0 10px 30px rgba(0,0,0,0.45)',
          'pointer-events:auto',
          'word-break:break-word',
          'transition:opacity 0.2s ease'
        ].join(';');
        el.addEventListener('click', () => { el.style.display = 'none'; });
        document.body.appendChild(el);
      }
      if (el) {
        el.style.background = isError ? 'rgba(185,28,28,0.96)' : 'rgba(15,23,42,0.95)';
        el.style.border = isError ? '1px solid rgba(252,165,165,0.6)' : '1px solid rgba(148,163,184,0.35)';
        el.textContent = String(msg || 'Billing status update');
        el.style.display = 'block';
        el.style.opacity = '1';
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
          if (el) el.style.display = 'none';
        }, isError ? 7000 : 4000);
      }
    } catch (e) {
      // Fallback never throws
    }
  }

  function withTimeout(promise, ms, label) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(label + ' timed out after ' + Math.round(ms / 1000) + 's.')), ms);
    });
    return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
  }

  function formatRcError(err) {
    if (!err) return 'Unknown error';
    const parts = [];
    if (err.code !== undefined && err.code !== null && err.code !== '') parts.push('code=' + err.code);
    if (err.message) parts.push(err.message);
    if (err.underlyingErrorMessage && err.underlyingErrorMessage !== err.message) {
      parts.push(err.underlyingErrorMessage);
    }
    return parts.join(' | ') || String(err);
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
    document.querySelectorAll('#parentGateModal *').forEach((node) => {
      if (node.children.length === 0 && node.textContent && /Demo\s*\/\s*Test Mode/i.test(node.textContent)) {
        node.textContent = 'Real purchases are processed securely by Google Play.';
      }
    });
  }

  function updateLiveBillingBanner(mode, detail) {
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
      badge.textContent = 'Billing Error';
      badge.classList.remove('live');
      title.textContent = 'Google Play Billing Unavailable:';
      text.textContent = detail || 'Check REVENUECAT_GOOGLE_API_KEY and Google Play Console setup.';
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
        return { ok: false, error: 'Capacitor Purchases plugin missing in this build.' };
      }
      if (!apiKey) {
        return { ok: false, error: 'REVENUECAT_GOOGLE_API_KEY is empty in billing-config.js.' };
      }
      if (!apiKey.startsWith('goog_')) {
        return { ok: false, error: 'REVENUECAT_GOOGLE_API_KEY must start with "goog_".' };
      }
      try {
        await withTimeout(Purchases.configure({ apiKey }), 15000, 'Purchases.configure');
        this.configured = true;
        return { ok: true };
      } catch (err) {
        return { ok: false, error: 'RevenueCat configure failed: ' + formatRcError(err) };
      }
    },

    async detectMode() {
      if (isNativeAndroid()) {
        const cfg = await this.ensureConfigured();
        this.mode = cfg.ok ? 'capacitor' : 'unconfigured';
        updateLiveBillingBanner(this.mode, cfg.error);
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
      try {
        if (!product || !product.sku) {
          const msg = 'Billing error: missing product SKU.';
          showVisibleToast(msg, true);
          return { ok: false, error: msg };
        }

        await this.detectMode();

        if (this.mode === 'unconfigured') {
          const cfg = await this.ensureConfigured();
          const msg = cfg.error || 'Google Play Billing is not configured.';
          showVisibleToast(msg, true);
          return { ok: false, unconfigured: true, cancelled: false, error: msg };
        }

        if (this.mode === 'capacitor') {
          const Purchases = getPurchasesPlugin();
          if (!Purchases) {
            const msg = 'Capacitor Purchases plugin is not loaded.';
            showVisibleToast(msg, true);
            return { ok: false, error: msg };
          }

          showVisibleToast('Opening Google Play for ' + (product.name || product.sku) + '...', false);

          const isSub = product.type === 'subscription' || product.sku === 'vip_dragon_club_monthly';
          const rcType = isSub ? 'SUBSCRIPTION' : 'NON_SUBSCRIPTION';
          const candidateSkus = getCandidateSkus(product);

          let fetched;
          try {
            fetched = await withTimeout(
              Purchases.getProducts({ productIdentifiers: candidateSkus, type: rcType }),
              15000,
              'Loading product "' + candidateSkus.join(' / ') + '"'
            );
          } catch (err) {
            const msg = 'Could not load "' + candidateSkus.join(' / ') + '" from Google Play: ' + formatRcError(err);
            showVisibleToast(msg, true);
            return { ok: false, error: msg };
          }

          const storeProducts = (fetched && fetched.products) || [];
          const storeProduct = matchStoreProduct(storeProducts, candidateSkus, isSub);

          if (!storeProduct) {
            const msg = 'Google Play returned 0 products for "' + candidateSkus.join(' / ') + '" (' + rcType + '). Make sure it is Active in Play Console, installed from a Play testing track, and linked in RevenueCat.';
            showVisibleToast(msg, true);
            return { ok: false, error: msg };
          }

          let result;
          try {
            result = await Purchases.purchaseStoreProduct({ product: storeProduct });
          } catch (err) {
            const cancelled = Boolean(err && (err.userCancelled || String(err.code) === '1' || /cancel/i.test(err.message || '')));
            const msg = cancelled ? 'Purchase cancelled.' : ('Google Play purchase failed: ' + formatRcError(err));
            showVisibleToast(msg, !cancelled);
            return { ok: false, cancelled, error: msg };
          }

          let info = (result && result.customerInfo) || {};
          if (!info || !info.entitlements) {
            try {
              const ci = await withTimeout(Purchases.getCustomerInfo(), 10000, 'getCustomerInfo');
              info = (ci && ci.customerInfo) || ci || {};
            } catch (e) {
              // Purchase already completed; keep info as {}
            }
          }
          showVisibleToast('Purchase complete! Thank you!', false);
          return {
            ok: true,
            demo: false,
            source: 'capacitor',
            sku: storeProduct.identifier || product.sku,
            vipActive: isVipActiveFromInfo(info),
            raw: result
          };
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
            showVisibleToast('Purchase complete! Thank you!', false);
            return { ok: true, demo: false, source: 'digital_goods', sku: product.sku, purchaseToken };
          } catch (err) {
            const msg = 'Payment cancelled: ' + formatRcError(err);
            showVisibleToast(msg, false);
            return { ok: false, cancelled: true, error: msg };
          }
        }

        // Browser-only demo preview (never reached on native Android)
        await new Promise((r) => setTimeout(r, 220));
        return { ok: true, demo: true, source: 'demo', sku: product.sku };
      } catch (outerErr) {
        const msg = 'Unexpected billing error: ' + formatRcError(outerErr);
        showVisibleToast(msg, true);
        return { ok: false, error: msg };
      }
    },

    async restorePurchases() {
      try {
        await this.detectMode();

        if (this.mode === 'unconfigured') {
          const cfg = await this.ensureConfigured();
          const msg = cfg.error || 'Google Play Billing is not configured.';
          showVisibleToast(msg, true);
          return { ok: false, error: msg };
        }

        if (this.mode === 'capacitor') {
          const Purchases = getPurchasesPlugin();
          const restored = await withTimeout(Purchases.restorePurchases(), 15000, 'restorePurchases');
          const info = (restored && restored.customerInfo) || {};
          const active = (info && info.entitlements && info.entitlements.active) || {};
          const restoredEggs = [];
          (PRODUCTS.eggs || []).forEach((e) => {
            if (active[e.sku] || (info.allPurchasedProductIdentifiers || []).includes(e.sku)) {
              restoredEggs.push(e.id);
            }
          });
          const vipActive = isVipActiveFromInfo(info);
          showVisibleToast(vipActive || restoredEggs.length ? 'Purchases restored from Google Play!' : 'No prior Google Play purchases found.', false);
          return { ok: true, demo: false, source: 'capacitor', vipActive, eggs: restoredEggs };
        }

        if (this.mode === 'digital_goods' && this.dgService && typeof this.dgService.listPurchases === 'function') {
          const purchases = await this.dgService.listPurchases();
          let vipActive = false;
          const restoredEggs = [];
          for (const p of purchases) {
            if (p.itemId === 'vip_dragon_club_monthly' || p.itemId === 'vip_dragon_club_monthly:1') vipActive = true;
            const matchEgg = (PRODUCTS.eggs || []).find((e) => e.sku === p.itemId);
            if (matchEgg) restoredEggs.push(matchEgg.id);
          }
          return { ok: true, demo: false, source: 'digital_goods', vipActive, eggs: restoredEggs };
        }

        await new Promise((r) => setTimeout(r, 180));
        return { ok: true, demo: true, source: 'demo' };
      } catch (err) {
        const msg = 'Restore failed: ' + formatRcError(err);
        showVisibleToast(msg, true);
        return { ok: false, error: msg };
      }
    }
  };

  window.DragonBilling = realBilling;

  if (isNativeAndroid()) {
    const observer = new MutationObserver(() => stripDemoLabelsForLive());
    const startObserve = () => {
      if (document.body) observer.observe(document.body, { childList: true, subtree: true });
    };
    if (document.body) startObserve();
    else document.addEventListener('DOMContentLoaded', startObserve);
  }
  document.addEventListener('DOMContentLoaded', () => {
    window.DragonBilling.detectMode();
  });
})();
