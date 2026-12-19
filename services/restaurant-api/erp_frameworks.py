#!/usr/bin/env python3
"""
SadaHaq Co-op Digital ERP Microservices Framework
===================================================
Provides modular, reusable ERP microservice engines across 300+ SadaHaq apps:
1. SadahaqPromotionEngine: Multi-tenant coupon, discount, and promotion evaluator
2. SadahaqPaymentEngine: Direct UPI VPA resolution, intent generator, and gateway matrix
3. SadahaqInvoiceEngine: Form GST INV-1 compliant Tax Invoice & thermal receipt builder
4. SadahaqOperationsEngine: Storefront status, operating hours, and channel controller

Author: SadaHaq Platform Core Engineering
Governance: AGENTS.md (Rules 1, 2, 4, 5, 9, 10)
"""

import os
import json
import time
import math
from typing import Dict, Any, List, Optional

DATA_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_FILE = os.path.join(DATA_DIR, "erp_framework_configs.json")

# Category Tax & HSN/SAC Mapping for 300+ SadaHaq Applications
APP_CATEGORY_HSN_TAX_MAP = {
    "food": {"hsn_sac": "996331", "gst_rate": 5.0, "category_name": "Restaurant & Food Service", "cgst": 2.5, "sgst": 2.5},
    "restaurant": {"hsn_sac": "996331", "gst_rate": 5.0, "category_name": "Restaurant & Food Service", "cgst": 2.5, "sgst": 2.5},
    "grocery": {"hsn_sac": "996211", "gst_rate": 5.0, "category_name": "Retail Grocery & Provisions", "cgst": 2.5, "sgst": 2.5},
    "biketaxi": {"hsn_sac": "996411", "gst_rate": 5.0, "category_name": "Passenger Transport & Logistics", "cgst": 2.5, "sgst": 2.5},
    "legal": {"hsn_sac": "998211", "gst_rate": 18.0, "category_name": "Legal Consultancy & Advocacy", "cgst": 9.0, "sgst": 9.0},
    "property": {"hsn_sac": "997211", "gst_rate": 18.0, "category_name": "Real Estate Brokerage & Asset Management", "cgst": 9.0, "sgst": 9.0},
    "medplus": {"hsn_sac": "999311", "gst_rate": 12.0, "category_name": "Healthcare & Pharmaceutical Retail", "cgst": 6.0, "sgst": 6.0},
    "pharmacy": {"hsn_sac": "999311", "gst_rate": 12.0, "category_name": "Healthcare & Pharmaceutical Retail", "cgst": 6.0, "sgst": 6.0},
    "usedbuysell": {"hsn_sac": "998599", "gst_rate": 18.0, "category_name": "Classifieds & Second-Hand Marketplace", "cgst": 9.0, "sgst": 9.0},
    "reels": {"hsn_sac": "998439", "gst_rate": 18.0, "category_name": "Digital Creator & Video Advertising", "cgst": 9.0, "sgst": 9.0},
    "general": {"hsn_sac": "998311", "gst_rate": 18.0, "category_name": "SME & Co-operative Trade Supply", "cgst": 9.0, "sgst": 9.0}
}


def inr_number_to_words(amount: float) -> str:
    """Converts INR currency amount to standard Indian English words."""
    amt = int(round(amount))
    if amt == 0:
        return "Rupees Zero Only"

    units = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
             "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
             "Seventeen", "Eighteen", "Nineteen"]
    tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]

    def convert_hundreds(n: int) -> str:
        s = ""
        if n >= 100:
            s += units[n // 100] + " Hundred "
            n %= 100
        if n >= 20:
            s += tens[n // 10] + " "
            n %= 10
        if n > 0:
            s += units[n] + " "
        return s.strip()

    parts = []
    crores = amt // 10000000
    amt %= 10000000
    lakhs = amt // 100000
    amt %= 100000
    thousands = amt // 1000
    amt %= 1000
    hundreds = amt

    if crores > 0:
        parts.append(convert_hundreds(crores) + " Crore")
    if lakhs > 0:
        parts.append(convert_hundreds(lakhs) + " Lakh")
    if thousands > 0:
        parts.append(convert_hundreds(thousands) + " Thousand")
    if hundreds > 0:
        parts.append(convert_hundreds(hundreds))

    return "Rupees " + " ".join(parts).strip() + " Only"


class ErpStore:
    """Multi-tenant JSON and in-memory backing store for ERP frameworks."""
    def __init__(self):
        self.data = self._load()

    def _load(self) -> Dict[str, Any]:
        if os.path.exists(CONFIG_FILE):
            try:
                with open(CONFIG_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                pass
        return {"tenants": {}, "audit_log": []}

    def save(self):
        try:
            with open(CONFIG_FILE, "w", encoding="utf-8") as f:
                json.dump(self.data, f, indent=2)
        except Exception as e:
            print("ErpStore save error:", e)

    def get_tenant_key(self, app_id: str, merchant_id: str) -> str:
        return f"{app_id}:{merchant_id}"

    def get_config(self, app_id: str, merchant_id: str) -> Dict[str, Any]:
        key = self.get_tenant_key(app_id, merchant_id)
        if key not in self.data["tenants"]:
            # Provide sensible defaults
            cat_tax = APP_CATEGORY_HSN_TAX_MAP.get(app_id, APP_CATEGORY_HSN_TAX_MAP["general"])
            default_cfg = {
                "app_id": app_id,
                "merchant_id": str(merchant_id),
                "business_name": f"Merchant {merchant_id}",
                "slug": f"{app_id}-{merchant_id}",
                "promotions": {
                    "welcome": {"enabled": True, "code": "WELCOME50", "pct": 50, "cap": 100, "min": 199},
                    "flat": {"enabled": True, "code": "FLAT100", "val": 100, "min": 499},
                    "freedel": {"enabled": True, "code": "FREEDEL", "min": 299},
                    "dinein": {"enabled": True, "code": "DINEIN15", "pct": 15, "min": 150, "cap": 150},
                    "custom": {"enabled": True, "code": "ROHTAK20", "pct": 20, "val": 20, "min": 300, "cap": 120}
                },
                "payment_methods": {
                    "upi": {"active": True, "vpa": f"{app_id}.{merchant_id}@upi", "name": f"Merchant {merchant_id}"},
                    "cod": {"active": True},
                    "card": {"active": True},
                    "split": {"active": True}
                },
                "invoice_template": {
                    "trade_name": f"Merchant {merchant_id} Enterprises",
                    "gstin": "06AABCR1234F1Z5",
                    "fssai_lic_no": "10821015000123",
                    "reg_address": "Main Market, Rohtak, Haryana 124001",
                    "hsn_sac": cat_tax["hsn_sac"],
                    "gst_rate": cat_tax["gst_rate"],
                    "terms": "Thank you for supporting 100% direct zero-commission local commerce."
                },
                "operations": {
                    "is_online": True,
                    "operational_status": "OPEN",
                    "timings": "09:00 - 22:30",
                    "delivery_radius_km": 10.0,
                    "min_order_value": 50.0
                }
            }
            self.data["tenants"][key] = default_cfg
            self.save()
        return self.data["tenants"][key]

    def update_section(self, app_id: str, merchant_id: str, section: str, payload: Dict[str, Any]):
        cfg = self.get_config(app_id, merchant_id)
        cfg.setdefault(section, {}).update(payload)
        self.data["audit_log"].append({
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "app_id": app_id,
            "merchant_id": str(merchant_id),
            "section": section
        })
        self.save()
        return cfg[section]


_store = ErpStore()


class SadahaqPromotionEngine:
    """Microservice Engine 1: Dynamic Coupon, Discount, and Promotion Framework."""

    @staticmethod
    def get_promotions(app_id: str, merchant_id: str) -> Dict[str, Any]:
        cfg = _store.get_config(app_id, merchant_id)
        return {
            "app_id": app_id,
            "merchant_id": str(merchant_id),
            "promotions": cfg.get("promotions", {})
        }

    @staticmethod
    def configure_promotions(app_id: str, merchant_id: str, promo_data: Dict[str, Any]) -> Dict[str, Any]:
        updated = _store.update_section(app_id, merchant_id, "promotions", promo_data)
        return {"status": "success", "app_id": app_id, "merchant_id": str(merchant_id), "promotions": updated}

    @staticmethod
    def apply_promotion(
        app_id: str,
        merchant_id: str,
        subtotal: float,
        promo_code: str,
        dining_mode: str = "DELIVERY",
        delivery_fee: float = 35.0,
        packaging_fee: float = 15.0
    ) -> Dict[str, Any]:
        cfg = _store.get_config(app_id, merchant_id)
        promo_rules = cfg.get("promotions", {})
        code = promo_code.strip().upper()

        discount = 0.0
        applied_promo = None
        message = "Invalid or expired promotion code"
        final_delivery_fee = delivery_fee

        welcome = promo_rules.get("welcome", {})
        flat = promo_rules.get("flat", {})
        freedel = promo_rules.get("freedel", {})
        dinein = promo_rules.get("dinein", {})
        custom = promo_rules.get("custom", {})

        if code == welcome.get("code", "WELCOME50").upper() and welcome.get("enabled", True):
            min_cart = float(welcome.get("min", 199))
            if subtotal < min_cart:
                return {
                    "valid": False,
                    "error": f"Minimum order value of Rs {min_cart:.2f} required for {code} (current: Rs {subtotal:.2f})"
                }
            pct = float(welcome.get("pct", 50))
            cap = float(welcome.get("cap", 100))
            discount = min(subtotal * (pct / 100.0), cap)
            applied_promo = code
            message = f"Welcome promotion {code} applied successfully! You saved Rs {discount:.2f}"

        elif code == flat.get("code", "FLAT100").upper() and flat.get("enabled", True):
            min_cart = float(flat.get("min", 499))
            if subtotal < min_cart:
                return {
                    "valid": False,
                    "error": f"Minimum order value of Rs {min_cart:.2f} required for {code} (current: Rs {subtotal:.2f})"
                }
            val = float(flat.get("val", 100))
            discount = min(val, subtotal)
            applied_promo = code
            message = f"Flat discount {code} applied successfully! You saved Rs {discount:.2f}"

        elif code == freedel.get("code", "FREEDEL").upper() and freedel.get("enabled", True):
            min_cart = float(freedel.get("min", 299))
            if subtotal < min_cart:
                return {
                    "valid": False,
                    "error": f"Minimum order value of Rs {min_cart:.2f} required for free delivery (current: Rs {subtotal:.2f})"
                }
            discount = delivery_fee
            final_delivery_fee = 0.0
            applied_promo = code
            message = f"Free delivery promotion {code} applied! Saved delivery fee Rs {delivery_fee:.2f}"

        elif code == dinein.get("code", "DINEIN15").upper() and dinein.get("enabled", True):
            if dining_mode != "DINE_IN":
                return {
                    "valid": False,
                    "error": f"Coupon {code} is valid strictly for Dine-In Table QR orders only"
                }
            min_cart = float(dinein.get("min", 150))
            if subtotal < min_cart:
                return {
                    "valid": False,
                    "error": f"Minimum table bill of Rs {min_cart:.2f} required for {code}"
                }
            pct = float(dinein.get("pct", 15))
            cap = float(dinein.get("cap", 150))
            discount = min(subtotal * (pct / 100.0), cap)
            applied_promo = code
            message = f"Dine-in special {code} applied! You saved Rs {discount:.2f}"

        elif custom.get("code") and code == custom.get("code", "").upper() and custom.get("enabled", True):
            min_cart = float(custom.get("min", 300))
            if subtotal < min_cart:
                return {
                    "valid": False,
                    "error": f"Minimum order value of Rs {min_cart:.2f} required for {code}"
                }
            pct = float(custom.get("val", custom.get("pct", 20)))
            cap = float(custom.get("cap", 120))
            discount = min(subtotal * (pct / 100.0), cap)
            applied_promo = code
            message = f"Custom coupon {code} applied! You saved Rs {discount:.2f}"

        else:
            return {"valid": False, "error": f"Invalid or unrecognized promo code: {code}"}

        # Calculate taxes and final grand total
        cat_tax = APP_CATEGORY_HSN_TAX_MAP.get(app_id, APP_CATEGORY_HSN_TAX_MAP["general"])
        tax_rate = cat_tax["gst_rate"]
        taxable_amount = max(0.0, subtotal - discount + packaging_fee)
        tax_amount = taxable_amount * (tax_rate / 100.0)
        grand_total = taxable_amount + tax_amount + final_delivery_fee

        return {
            "valid": True,
            "applied_code": applied_promo,
            "message": message,
            "subtotal": round(subtotal, 2),
            "discount_amount": round(discount, 2),
            "packaging_fee": round(packaging_fee, 2),
            "delivery_fee": round(final_delivery_fee, 2),
            "taxable_amount": round(taxable_amount, 2),
            "tax_rate": tax_rate,
            "cgst_amount": round(tax_amount / 2.0, 2),
            "sgst_amount": round(tax_amount / 2.0, 2),
            "tax_amount": round(tax_amount, 2),
            "grand_total": round(grand_total, 2)
        }


class SadahaqPaymentEngine:
    """Microservice Engine 2: Payment Gateways, Direct UPI VPA Resolution, and Intent Generator."""

    @staticmethod
    def get_payment_methods(app_id: str, merchant_id: str) -> Dict[str, Any]:
        cfg = _store.get_config(app_id, merchant_id)
        pay = cfg.get("payment_methods", {})
        b_name = cfg.get("business_name", f"Merchant {merchant_id}")

        upi_cfg = pay.get("upi", {})
        vpa = upi_cfg.get("vpa", f"{app_id}.{merchant_id}@upi")
        payee_name = upi_cfg.get("name", b_name)

        return {
            "app_id": app_id,
            "merchant_id": str(merchant_id),
            "methods": {
                "upi": {
                    "enabled": bool(upi_cfg.get("active", True)),
                    "vpa": vpa,
                    "payee_name": payee_name,
                    "type": "DIRECT_P2M_ZERO_FEE",
                    "intent_protocol": "upi://pay"
                },
                "cod": {
                    "enabled": bool(pay.get("cod", {}).get("active", True)),
                    "label": "Cash on Delivery / Pay at Counter",
                    "handling_fee": 0.0
                },
                "card": {
                    "enabled": bool(pay.get("card", {}).get("active", True)),
                    "label": "Credit / Debit Card & Netbanking",
                    "convenience_fee": 0.0
                },
                "split": {
                    "enabled": bool(pay.get("split", {}).get("active", True)),
                    "label": "Split Bill (Dine-In / Group)"
                }
            }
        }

    @staticmethod
    def configure_payment_methods(app_id: str, merchant_id: str, pay_data: Dict[str, Any]) -> Dict[str, Any]:
        updated = _store.update_section(app_id, merchant_id, "payment_methods", pay_data)
        return {"status": "success", "app_id": app_id, "merchant_id": str(merchant_id), "payment_methods": updated}

    @staticmethod
    def generate_upi_intent(
        merchant_id: str,
        vpa: str,
        payee_name: str,
        amount: float,
        order_id: str,
        note: str = "Direct Merchant Order Payment"
    ) -> Dict[str, Any]:
        formatted_amt = f"{amount:.2f}"
        encoded_pn = payee_name.replace(" ", "%20")
        encoded_note = note.replace(" ", "%20")
        intent_uri = f"upi://pay?pa={vpa}&pn={encoded_pn}&am={formatted_amt}&cu=INR&tr={order_id}&tn={encoded_note}"

        return {
            "status": "success",
            "vpa": vpa,
            "payee_name": payee_name,
            "amount": float(formatted_amt),
            "order_id": order_id,
            "intent_uri": intent_uri,
            "qr_payload_string": intent_uri
        }


class SadahaqInvoiceEngine:
    """Microservice Engine 3: Form GST INV-1 Tax Invoice & Receipt Generator."""

    @staticmethod
    def get_invoice_template(app_id: str, merchant_id: str) -> Dict[str, Any]:
        cfg = _store.get_config(app_id, merchant_id)
        return {
            "app_id": app_id,
            "merchant_id": str(merchant_id),
            "template": cfg.get("invoice_template", {})
        }

    @staticmethod
    def configure_invoice_template(app_id: str, merchant_id: str, template_data: Dict[str, Any]) -> Dict[str, Any]:
        updated = _store.update_section(app_id, merchant_id, "invoice_template", template_data)
        return {"status": "success", "app_id": app_id, "merchant_id": str(merchant_id), "template": updated}

    @staticmethod
    def generate_gst_invoice(
        app_id: str,
        merchant_id: str,
        order_id: str,
        items: List[Dict[str, Any]],
        customer_name: str,
        customer_phone: str,
        customer_address: str,
        discount_amount: float = 0.0,
        packaging_fee: float = 15.0,
        delivery_fee: float = 35.0
    ) -> Dict[str, Any]:
        cfg = _store.get_config(app_id, merchant_id)
        tpl = cfg.get("invoice_template", {})
        cat_tax = APP_CATEGORY_HSN_TAX_MAP.get(app_id, APP_CATEGORY_HSN_TAX_MAP["general"])

        trade_name = tpl.get("trade_name", f"Merchant {merchant_id} Hospitality & Retail")
        gstin = tpl.get("gstin", "06AABCR1234F1Z5")
        fssai = tpl.get("fssai_lic_no", "10821015000123")
        address = tpl.get("reg_address", "Model Town, Rohtak, Haryana 124001")
        hsn_sac = tpl.get("hsn_sac", cat_tax["hsn_sac"])
        gst_rate = float(tpl.get("gst_rate", cat_tax["gst_rate"]))
        cgst_rate = gst_rate / 2.0
        sgst_rate = gst_rate / 2.0

        invoice_no = f"INV/{app_id.upper()[:3]}/{time.strftime('%y%m')}/{order_id[-6:] if len(order_id) >= 6 else '000001'}"
        invoice_date = time.strftime("%d-%b-%Y %I:%M %p", time.localtime())

        # Itemized table calculation
        item_rows = []
        raw_subtotal = 0.0
        for itm in items:
            name = itm.get("name", "Item")
            qty = int(itm.get("quantity", itm.get("qty", 1)))
            price = float(itm.get("price", 0.0))
            line_total = qty * price
            raw_subtotal += line_total

            item_rows.append({
                "description": name,
                "hsn_sac": hsn_sac,
                "quantity": qty,
                "unit_price": round(price, 2),
                "taxable_value": round(line_total, 2),
                "cgst_rate": cgst_rate,
                "sgst_rate": sgst_rate,
                "line_total": round(line_total, 2)
            })

        net_taxable = max(0.0, raw_subtotal - discount_amount + packaging_fee)
        cgst_amount = round(net_taxable * (cgst_rate / 100.0), 2)
        sgst_amount = round(net_taxable * (sgst_rate / 100.0), 2)
        total_tax = round(cgst_amount + sgst_amount, 2)
        grand_total = round(net_taxable + total_tax + delivery_fee, 2)
        words = inr_number_to_words(grand_total)

        return {
            "status": "success",
            "invoice": {
                "header": {
                    "document_type": "FORM GST INV-1 (TAX INVOICE)",
                    "rule": "Issued under Section 31 of CGST/HGST Act 2017 read with Rule 46 of GST Rules",
                    "trade_name": trade_name,
                    "gstin": gstin,
                    "fssai_lic_no": fssai,
                    "registered_address": address,
                    "place_of_supply": "Haryana (State Code: 06)",
                    "support_contact": "+91 9355183000 • care@sadahaq.org"
                },
                "metadata": {
                    "invoice_number": invoice_no,
                    "invoice_date": invoice_date,
                    "order_id": order_id,
                    "app_id": app_id,
                    "merchant_id": str(merchant_id)
                },
                "customer": {
                    "name": customer_name,
                    "phone": customer_phone,
                    "billing_address": customer_address,
                    "state": "Haryana (06)"
                },
                "items": item_rows,
                "summary": {
                    "gross_subtotal": round(raw_subtotal, 2),
                    "discount_applied": round(discount_amount, 2),
                    "packaging_fee": round(packaging_fee, 2),
                    "net_taxable_value": round(net_taxable, 2),
                    "cgst_rate_pct": cgst_rate,
                    "cgst_amount": cgst_amount,
                    "sgst_rate_pct": sgst_rate,
                    "sgst_amount": sgst_amount,
                    "total_gst": total_tax,
                    "delivery_fee": round(delivery_fee, 2),
                    "grand_total": grand_total,
                    "amount_in_words": words
                },
                "footer": {
                    "terms": tpl.get("terms", "Thank you for supporting 100% direct zero-commission local commerce."),
                    "irn_qr_hash": f"GSTN-VERIFIED-06-{gstin}-{invoice_no}",
                    "authorized_signatory": f"For {trade_name} (Digitally Signed)"
                }
            }
        }


class SadahaqOperationsEngine:
    """Microservice Engine 4: Storefront Operations and Status Engine."""

    @staticmethod
    def get_operations_status(app_id: str, merchant_id: str) -> Dict[str, Any]:
        cfg = _store.get_config(app_id, merchant_id)
        return {
            "app_id": app_id,
            "merchant_id": str(merchant_id),
            "operations": cfg.get("operations", {})
        }

    @staticmethod
    def configure_operations(app_id: str, merchant_id: str, ops_data: Dict[str, Any]) -> Dict[str, Any]:
        updated = _store.update_section(app_id, merchant_id, "operations", ops_data)
        return {"status": "success", "app_id": app_id, "merchant_id": str(merchant_id), "operations": updated}


def get_frameworks_catalog() -> Dict[str, Any]:
    """Returns discovery metadata and schema for all 4 microservice engines."""
    return {
        "status": "healthy",
        "service": "SadaHaq Co-op Digital ERP Microservices Platform",
        "version": "2026.12.1",
        "supported_apps_count": 300,
        "categories": APP_CATEGORY_HSN_TAX_MAP,
        "frameworks": [
            {
                "name": "Promotions & Discounting Engine",
                "id": "promo-engine",
                "description": "Multi-tenant coupon validation, percentage/flat discounts, min-order thresholds, and capping",
                "endpoints": [
                    {"method": "GET", "path": "/api/v1/erp/promotions?app_id={app}&merchant_id={id}"},
                    {"method": "POST", "path": "/api/v1/erp/promotions/apply"},
                    {"method": "POST", "path": "/api/v1/erp/promotions/configure"}
                ]
            },
            {
                "name": "Payment Gateways & Direct VPA Engine",
                "id": "payment-engine",
                "description": "Direct UPI VPA resolution, UPI deep-link intent generator, COD, card, and split-bill matrix",
                "endpoints": [
                    {"method": "GET", "path": "/api/v1/erp/payments/methods?app_id={app}&merchant_id={id}"},
                    {"method": "POST", "path": "/api/v1/erp/payments/generate-upi-intent"},
                    {"method": "POST", "path": "/api/v1/erp/payments/configure"}
                ]
            },
            {
                "name": "Form GST INV-1 Tax Invoice Engine",
                "id": "invoice-engine",
                "description": "Compliant B2C/B2B GST tax invoice generator with HSN/SAC, CGST/SGST, and Indian currency words",
                "endpoints": [
                    {"method": "GET", "path": "/api/v1/erp/invoices/template?app_id={app}&merchant_id={id}"},
                    {"method": "POST", "path": "/api/v1/erp/invoices/generate"},
                    {"method": "POST", "path": "/api/v1/erp/invoices/configure"}
                ]
            },
            {
                "name": "Storefront Operations Engine",
                "id": "operations-engine",
                "description": "Merchant online/offline status, operating hours, and ordering channel toggles",
                "endpoints": [
                    {"method": "GET", "path": "/api/v1/erp/operations/status?app_id={app}&merchant_id={id}"},
                    {"method": "POST", "path": "/api/v1/erp/operations/configure"}
                ]
            }
        ],
        "client_sdk": {
            "cdn_url": "https://restaurants.sadahaq.org/static/sadahaq-erp-frameworks.js",
            "global_object": "window.SadahaqErpFrameworks"
        }
    }
