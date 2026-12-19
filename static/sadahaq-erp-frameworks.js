/**
 * SadaHaq Co-op Digital ERP Frameworks Universal Client SDK
 * ==========================================================
 * Universal client-side library to be reused across all 300+ SadaHaq Apps:
 * - restaurants.sadahaq.org (Food & Dining)
 * - grocery.sadahaq.org (Provisions & FMCG)
 * - biketaxi.sadahaq.org (Ride & Logistics)
 * - medplus.sadahaq.org (Healthcare & Pharmacy)
 * - legal.sadahaq.org (Legal & Advocacy)
 * - usedbuysell.sadahaq.org (Classifieds)
 * - property.sadahaq.org (Real Estate)
 * - reels.sadahaq.org (Creator Commerce)
 *
 * Provides:
 * 1. SadahaqErpFrameworks.PromoEngine
 * 2. SadahaqErpFrameworks.PaymentEngine
 * 3. SadahaqErpFrameworks.InvoiceEngine
 * 4. SadahaqErpFrameworks.OperationsEngine
 */

(function(window) {
  'use strict';

  const API_BASE = '/api/v1/erp';

  async function apiFetch(endpoint, method = 'GET', body = null) {
    const opts = {
      method: method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (body) {
      opts.body = JSON.stringify(body);
    }
    try {
      const resp = await fetch(`${API_BASE}/${endpoint}`, opts);
      return await resp.json();
    } catch (err) {
      console.warn(`[SadahaqErp] API Call to ${endpoint} failed, falling back:`, err);
      return null;
    }
  }

  // 1. PROMOTIONS & DISCOUNTING ENGINE
  const PromoEngine = {
    async applyPromotion(arg1, merchantId = '18937206', subtotal = 0, promoCode = '', diningMode = 'DELIVERY', deliveryFee = 35, packagingFee = 15) {
      const opts = (typeof arg1 === 'object' && arg1 !== null) ? arg1 : {
        appId: arg1,
        merchantId,
        subtotal,
        promoCode,
        diningMode,
        deliveryFee,
        packagingFee
      };

      const payload = {
        app_id: opts.appId || 'food',
        merchant_id: String(opts.merchantId || '18937206'),
        subtotal: parseFloat(opts.subtotal) || 0,
        promo_code: (opts.promoCode || opts.couponCode || '').trim().toUpperCase(),
        dining_mode: opts.diningMode || opts.channel || 'DELIVERY',
        delivery_fee: parseFloat(opts.deliveryFee) || 0,
        packaging_fee: parseFloat(opts.packagingFee) || 0
      };

      const serverRes = await apiFetch('promotions/apply', 'POST', payload);
      if (serverRes && typeof serverRes.valid !== 'undefined') {
        return serverRes;
      }

      // Offline resilient fallback
      const code = payload.promo_code;
      let discount = 0;
      let finalDelFee = payload.delivery_fee;
      let msg = '';

      if (code === 'WELCOME50') {
        if (payload.subtotal < 199) return { valid: false, error: 'Min order Rs 199 required for WELCOME50' };
        discount = Math.min(payload.subtotal * 0.5, 100);
        msg = `Welcome coupon WELCOME50 applied! Saved Rs ${discount.toFixed(2)}`;
      } else if (code === 'FLAT100') {
        if (payload.subtotal < 499) return { valid: false, error: 'Min order Rs 499 required for FLAT100' };
        discount = Math.min(100, payload.subtotal);
        msg = `Flat discount FLAT100 applied! Saved Rs ${discount.toFixed(2)}`;
      } else if (code === 'FREEDEL') {
        if (payload.subtotal < 299) return { valid: false, error: 'Min order Rs 299 required for Free Delivery' };
        discount = payload.delivery_fee;
        finalDelFee = 0;
        msg = `Free delivery applied! Saved delivery fee Rs ${payload.delivery_fee.toFixed(2)}`;
      } else if (code === 'DINEIN15') {
        if (diningMode !== 'DINE_IN') return { valid: false, error: 'DINEIN15 is valid strictly for Dine-In Table QR orders' };
        if (payload.subtotal < 150) return { valid: false, error: 'Min order Rs 150 required for DINEIN15' };
        discount = Math.min(payload.subtotal * 0.15, 150);
        msg = `Dine-In special DINEIN15 applied! Saved Rs ${discount.toFixed(2)}`;
      } else if (code === 'ROHTAK20') {
        if (payload.subtotal < 300) return { valid: false, error: 'Min order Rs 300 required for ROHTAK20' };
        discount = Math.min(payload.subtotal * 0.20, 120);
        msg = `Special coupon ROHTAK20 applied! Saved Rs ${discount.toFixed(2)}`;
      } else {
        return { valid: false, error: 'Invalid or expired coupon code' };
      }

      const taxable = Math.max(0, payload.subtotal - discount + payload.packaging_fee);
      const tax = taxable * 0.05;
      const total = taxable + tax + finalDelFee;

      return {
        valid: true,
        applied_code: code,
        message: msg,
        subtotal: payload.subtotal,
        discount_amount: discount,
        packaging_fee: payload.packaging_fee,
        delivery_fee: finalDelFee,
        taxable_amount: taxable,
        tax_amount: tax,
        grand_total: total
      };
    },

    async getPromotions(appId = 'food', merchantId = '18937206') {
      const res = await apiFetch(`promotions?app_id=${encodeURIComponent(appId)}&merchant_id=${encodeURIComponent(merchantId)}`);
      return res ? res.promotions : null;
    },

    async configurePromotions(appId = 'food', merchantId = '18937206', promotions) {
      return await apiFetch('promotions/configure', 'POST', {
        app_id: appId,
        merchant_id: String(merchantId),
        promotions: promotions
      });
    }
  };

  // 2. PAYMENT GATEWAYS & UPI INTENT ENGINE
  const PaymentEngine = {
    async getPaymentMethods(appId = 'food', merchantId = '18937206') {
      const res = await apiFetch(`payments/methods?app_id=${encodeURIComponent(appId)}&merchant_id=${encodeURIComponent(merchantId)}`);
      return res ? res.methods : null;
    },

    async generateUpiIntent(arg1, vpa, payeeName, amount, orderId, note = 'Order Payment') {
      const opts = (typeof arg1 === 'object' && arg1 !== null) ? arg1 : {
        merchantId: arg1,
        vpa,
        payeeName,
        amount,
        orderId,
        note
      };
      return await apiFetch('payments/generate-upi-intent', 'POST', {
        merchant_id: String(opts.merchantId || '18937206'),
        vpa: opts.vpa,
        payee_name: opts.payeeName,
        amount: parseFloat(opts.amount) || 0,
        order_id: opts.orderId,
        note: opts.note || 'Order Payment'
      });
    },

    async configurePaymentMethods(appId = 'food', merchantId = '18937206', paymentMethods) {
      return await apiFetch('payments/configure', 'POST', {
        app_id: appId,
        merchant_id: String(merchantId),
        payment_methods: paymentMethods
      });
    }
  };

  // 3. GST TAX INVOICE & RECEIPT ENGINE
  const InvoiceEngine = {
    async getInvoiceTemplate(appId = 'food', merchantId = '18937206') {
      const res = await apiFetch(`invoices/template?app_id=${encodeURIComponent(appId)}&merchant_id=${encodeURIComponent(merchantId)}`);
      return res ? res.template : null;
    },

    async configureInvoiceTemplate(appId = 'food', merchantId = '18937206', template) {
      return await apiFetch('invoices/configure', 'POST', {
        app_id: appId,
        merchant_id: String(merchantId),
        template: template
      });
    },

    async generateGstInvoice(arg1, merchantId, orderId, items, customerName, customerPhone, customerAddress, discountAmount = 0, packagingFee = 15, deliveryFee = 35) {
      const opts = (typeof arg1 === 'object' && arg1 !== null) ? arg1 : {
        appId: arg1,
        merchantId,
        orderId,
        items,
        customerName,
        customerPhone,
        customerAddress,
        discountAmount,
        packagingFee,
        deliveryFee
      };
      return await apiFetch('invoices/generate', 'POST', {
        app_id: opts.appId || 'food',
        merchant_id: String(opts.merchantId || '18937206'),
        order_id: opts.orderId,
        items: opts.items || [],
        customer_name: opts.customerName,
        customer_phone: opts.customerPhone,
        customer_address: opts.customerAddress,
        discount_amount: parseFloat(opts.discountAmount) || 0,
        packaging_fee: parseFloat(opts.packagingFee) || 0,
        delivery_fee: parseFloat(opts.deliveryFee) || 0
      });
    }
  };

  // 4. STOREFRONT OPERATIONS ENGINE
  const OperationsEngine = {
    async getOperationsStatus(appId = 'food', merchantId = '18937206') {
      const res = await apiFetch(`operations/status?app_id=${encodeURIComponent(appId)}&merchant_id=${encodeURIComponent(merchantId)}`);
      return res ? res.operations : null;
    },

    async configureOperations(appId = 'food', merchantId = '18937206', operations) {
      return await apiFetch('operations/configure', 'POST', {
        app_id: appId,
        merchant_id: String(merchantId),
        operations: operations
      });
    }
  };

  // Export to global window namespace
  window.SadahaqErpFrameworks = {
    version: '2026.12.1',
    PromoEngine,
    PaymentEngine,
    InvoiceEngine,
    OperationsEngine,
    async getCatalog() {
      return await apiFetch('frameworks/catalog');
    }
  };

  console.log('[SadahaqErpFrameworks] Initialized successfully for 300+ Apps.');
})(typeof window !== 'undefined' ? window : this);
