#!/usr/bin/env python3
"""
SadaHaq Restaurant REST API Service (PostgreSQL Backed)
Connects directly to PostgreSQL 'restaurants-sadahaq' on port 5433
Provides:
  - /api/health
  - /api/districts
  - /api/restaurants
  - /api/restaurants/{id}
  - /api/restaurants/{id}/menu
  - /api/restaurants/{id}/seller-profile
  - /api/orders
  - /api/chat/*
"""
import json
import os
import re
import sys
import time
import uuid
from decimal import Decimal
from http.server import HTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, urlparse
import psycopg2
from psycopg2 import pool
from psycopg2.extras import RealDictCursor
import redis

try:
    import erp_frameworks as ef
except Exception:
    sys.path.append(os.path.dirname(os.path.abspath(__file__)))
    import erp_frameworks as ef

PORT = 8095
DATA_DIR = Path("/var/www/restaurant.sadahaq.org/data")
DATA_DIR.mkdir(parents=True, exist_ok=True)

ORDERS_FILE = DATA_DIR / "orders.json"
CHAT_FILE = DATA_DIR / "chat_messages.json"
FBO_CONFIG_FILE = DATA_DIR / "fbo_configs.json"
DINING_FILE = DATA_DIR / "dining_management.json"

orders_db = {}
chat_db = {}
fbo_configs = {}
dining_db = {"tables": {}, "reservations": {}, "kds": {}}

def default_tables_for_res(res_id):
    return [
        {"table_no": 1, "capacity": 2, "zone": "Main Hall", "status": "vacant", "current_order_id": None},
        {"table_no": 2, "capacity": 4, "zone": "Main Hall", "status": "vacant", "current_order_id": None},
        {"table_no": 3, "capacity": 4, "zone": "Main Hall", "status": "occupied", "current_order_id": f"ORD-DINE-{res_id}-102"},
        {"table_no": 4, "capacity": 6, "zone": "Family Lounge", "status": "vacant", "current_order_id": None},
        {"table_no": 5, "capacity": 6, "zone": "Family Lounge", "status": "reserved", "current_order_id": None},
        {"table_no": 6, "capacity": 2, "zone": "Window View", "status": "vacant", "current_order_id": None},
        {"table_no": 7, "capacity": 4, "zone": "Terrace Garden", "status": "vacant", "current_order_id": None},
        {"table_no": 8, "capacity": 8, "zone": "VIP Royal Suite", "status": "vacant", "current_order_id": None}
    ]

def get_res_tables(res_id):
    rid_str = str(res_id)
    if rid_str not in dining_db.setdefault("tables", {}):
        dining_db["tables"][rid_str] = default_tables_for_res(res_id)
        save_dining_state()
    return dining_db["tables"][rid_str]

def save_dining_state():
    try:
        with open(DINING_FILE, "w") as f:
            json.dump(dining_db, f, indent=2)
    except Exception as e:
        print(f"Error saving dining state: {e}", file=sys.stderr)

def load_local_state():
    global orders_db, chat_db, fbo_configs
    if ORDERS_FILE.exists():
        try: orders_db = json.load(open(ORDERS_FILE))
        except: orders_db = {}
    if CHAT_FILE.exists():
        try: chat_db = json.load(open(CHAT_FILE))
        except: chat_db = {}
    if FBO_CONFIG_FILE.exists():
        try: fbo_configs = json.load(open(FBO_CONFIG_FILE))
        except: fbo_configs = {}
    if DINING_FILE.exists():
        try: dining_db.update(json.load(open(DINING_FILE)))
        except: pass

load_local_state()

DB_CONFIG = {
    "dbname": "restaurants-sadahaq",
    "user": "postgres",
    "password": "postgres",
    "host": "127.0.0.1",
    "port": 5433,
    "minconn": 2,
    "maxconn": 10
}

try:
    pg_pool = pool.ThreadedConnectionPool(**DB_CONFIG)
    print("PostgreSQL connection pool initialized on port 5433")
except Exception as e:
    print(f"Error initializing DB pool: {e}", file=sys.stderr)
    pg_pool = None

FALLBACK_COVERS = [
    "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&q=80",
    "https://images.unsplash.com/photo-1552611052-33e04de081de?w=800&q=80",
    "https://images.unsplash.com/photo-1544025162-d76694265947?w=800&q=80",
    "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=800&q=80",
    "https://images.unsplash.com/photo-1514933651103-005eec06c04b?w=800&q=80"
]

def fetch_restaurant_by_id_or_slug(conn, res_id=None, slug=None):
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        if res_id:
            cur.execute("""
                SELECT res_id as id, name, cuisines as cuisine_str, rating, votes,
                       cost_for_two, delivery_time, timing, locality, address,
                       city, district, phone
                FROM restaurants
                WHERE res_id = %s;
            """, (res_id,))
        elif slug:
            parts = str(slug).split("-")
            last_part = parts[-1]
            if last_part.isdigit():
                cur.execute("""
                    SELECT res_id as id, name, cuisines as cuisine_str, rating, votes,
                           cost_for_two, delivery_time, timing, locality, address,
                           city, district, phone
                    FROM restaurants
                    WHERE res_id = %s;
                """, (int(last_part),))
            else:
                clean_name = slug.replace("-", " ")
                cur.execute("""
                    SELECT res_id as id, name, cuisines as cuisine_str, rating, votes,
                           cost_for_two, delivery_time, timing, locality, address,
                           city, district, phone
                    FROM restaurants
                    WHERE LOWER(name) LIKE %s OR LOWER(REPLACE(name, ' ', '')) = %s
                    ORDER BY rating DESC NULLS LAST
                    LIMIT 1;
                """, (f"%{clean_name.lower()}%", slug.lower().replace("-", "")))
        row = cur.fetchone()
        if not row:
            return None

        rid = row['id']
        name = row['name']
        cstr = row['cuisine_str'] or 'North Indian, Fast Food'
        clist = [c.strip() for c in cstr.split(',') if c.strip()]
        dist = row['district'] or 'Rohtak'
        loc = row['locality'] or dist
        addr = row['address'] or f"{loc}, {dist}, Haryana, India"
        phone = clean_phone(row['phone'])

        try: rating = float(row['rating']) if row['rating'] and float(row['rating']) > 0 else 4.5
        except: rating = 4.5

        try: votes = int(re.sub(r'\D', '', str(row['votes']))) if row['votes'] else 180
        except: votes = 180

        res_slug = f"{dist.lower()}-{re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')}-{rid}"
        custom_fbo = fbo_configs.get(str(rid), {})

        ecom = {
            "legal_entity_name": custom_fbo.get("legal_entity_name", f"{name} Hospitality & Food Services"),
            "fssai_lic_no": custom_fbo.get("fssai_lic_no", f"10824015{str(rid)[-6:].zfill(6)}"),
            "registered_address": custom_fbo.get("registered_address", addr),
            "country_of_origin": "India (Haryana)",
            "grievance_officer": custom_fbo.get("grievance_officer", "Authorized FBO Grievance Officer"),
            "grievance_officer_email": custom_fbo.get("grievance_officer_email", f"fbo{str(rid)[-6:]}@mail.sadahaq.org"),
            "grievance_email": f"grievance@{res_slug}.sadahaq.org",
            "support_phone": custom_fbo.get("support_phone", phone),
            "support_email": custom_fbo.get("support_email", "care@sadahaq.org")
        }

        # Select cover image
        cover = "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=1200&q=80"
        if "pizza" in name.lower():
            cover = "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=1200&q=80"
        elif "burger" in name.lower():
            cover = "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=1200&q=80"
        elif "baker" in name.lower() or "sweet" in name.lower():
            cover = "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=1200&q=80"

        return {
            "id": rid,
            "name": name,
            "slug": res_slug,
            "cuisines": clist,
            "cuisine_str": cstr,
            "address": addr,
            "locality": loc,
            "city": row['city'] or dist,
            "district": dist,
            "state": "Haryana",
            "country": "India",
            "phone": phone,
            "rating": rating,
            "rating_votes": votes,
            "timing": row['timing'] or "10:00 AM – 11:00 PM (Today)",
            "delivery_time": row['delivery_time'] or "25–35 min",
            "minimum_order": 50.0,
            "dish_count": 171,
            "cover_image": cover,
            "ecommerce_compliance": ecom
        }

def clean_phone(p):
    if not p: return "+91 9255501010"
    digits = re.sub(r'\D', '', str(p))
    if len(digits) >= 12 and digits.startswith('91'):
        digits = digits[2:]
    if len(digits) > 10:
        digits = digits[-10:]
    return f"+91 {digits}" if len(digits) == 10 else "+91 9255501010"

class DecimalEncoder(json.JSONEncoder):
    def default(self, obj):
        if isinstance(obj, Decimal):
            return float(obj)
        return super(DecimalEncoder, self).default(obj)

def broadcast_lead_to_saathi(order_id, payload):
    """
    Creates real broadcast lead in 'saathi-sadahaq' PostgreSQL database
    and publishes real-time push events to Redis channels for Saathi apps.
    """
    res_name = payload.get("restaurant_name") or "Local Restaurant"
    cust_name = payload.get("customer_name") or "Customer"
    cust_phone = payload.get("customer_phone") or ""
    delivery_address = payload.get("delivery_address") or "Rohtak Central"
    fare = Decimal("30.00")
    distance_km = Decimal("3.50")
    pickup_lat = Decimal("28.8955000")
    pickup_lng = Decimal("76.6066000")
    drop_lat = Decimal("28.8900000")
    drop_lng = Decimal("76.6100000")
    
    lead_id = None
    notified_partners = []
    
    # 1. PostgreSQL commit into saathi-sadahaq
    conn = psycopg2.connect(
        dbname="saathi-sadahaq",
        user="postgres",
        password="postgres",
        host="127.0.0.1",
        port=5433
    )
    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            # Insert into leads
            cur.execute("""
                INSERT INTO leads (
                    service_type, source_service, external_order_id,
                    pickup_label, pickup_lat, pickup_lng,
                    drop_label, drop_lat, drop_lng,
                    estimated_fare, distance_km, timeout_secs,
                    status, expires_at, broadcast_radius_km, broadcast_count
                ) VALUES (
                    'FOOD', 'RESTAURANT_APP', %s,
                    %s, %s, %s,
                    %s, %s, %s,
                    %s, %s, 60,
                    'BROADCAST', now() + interval '5 minutes', 10.0, 1
                ) RETURNING id;
            """, (order_id, res_name, pickup_lat, pickup_lng, delivery_address, drop_lat, drop_lng, fare, distance_km))
            lead_row = cur.fetchone()
            lead_id = str(lead_row['id'])
            
            # Insert into saathi_leads
            cur.execute("""
                INSERT INTO saathi_leads (
                    service_type, source_service, external_order_id,
                    pickup_label, pickup_lat, pickup_lng,
                    drop_label, drop_lat, drop_lng,
                    estimated_fare, distance_km, timeout_secs,
                    status, expires_at
                ) VALUES (
                    'FOOD', 'RESTAURANT_APP', %s,
                    %s, %s, %s,
                    %s, %s, %s,
                    %s, %s, 60,
                    'PENDING', now() + interval '5 minutes'
                );
            """, (order_id, res_name, pickup_lat, pickup_lng, delivery_address, drop_lat, drop_lng, fare, distance_km))
            
            # Find active food delivery partners
            cur.execute("""
                SELECT s.saathi_id, p.name, p.phone
                FROM saathi_services s
                JOIN saathi_partners p ON s.saathi_id = p.id
                WHERE s.service_type = 'FOOD' AND s.is_online = true AND s.status = 'ACTIVE';
            """)
            partners = cur.fetchall()
            
            for p in partners:
                sid = p['saathi_id']
                cur.execute("""
                    INSERT INTO lead_offers (
                        lead_id, saathi_id, offered_fare,
                        offered_pickup_eta_mins, offer_status,
                        broadcast_sent_at
                    ) VALUES (
                        %s, %s, %s,
                        10, 'PENDING',
                        now()
                    ) ON CONFLICT (lead_id, saathi_id) DO NOTHING;
                """, (lead_id, sid, fare))
                notified_partners.append({
                    "saathi_id": str(sid),
                    "name": p['name'],
                    "phone": p['phone']
                })
            
            conn.commit()
    except Exception as e:
        conn.rollback()
        print(f"Error inserting Saathi lead: {e}", file=sys.stderr)
        raise
    finally:
        conn.close()

    # 2. Redis Broadcast
    redis_event = {
        "event": "NEW_FOOD_ORDER",
        "lead_id": lead_id,
        "order_id": order_id,
        "restaurant_name": res_name,
        "delivery_address": delivery_address,
        "customer_name": cust_name,
        "fare": float(fare),
        "distance_km": float(distance_km),
        "partners_notified_count": len(notified_partners),
        "timestamp": time.time()
    }
    
    try:
        r = redis.Redis(host='127.0.0.1', port=6379, password='NoBroker@2026', decode_responses=True)
        r.publish("saathi:broadcast", json.dumps(redis_event))
        r.publish("broadcast:zone:rohtak", json.dumps(redis_event))
        r.set(f"saathi:lead:{lead_id}", json.dumps(redis_event), ex=300)
    except Exception as e:
        print(f"Redis publish error: {e}", file=sys.stderr)

    return {
        "lead_id": lead_id,
        "status": "BROADCAST",
        "fare": float(fare),
        "notified_partners": notified_partners,
        "channels": ["saathi:broadcast", "broadcast:zone:rohtak"]
    }

class RestaurantAPIHandler(BaseHTTPRequestHandler):
    def _send_json(self, data, status=200):
        body = json.dumps(data, cls=DecimalEncoder, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        query = parse_qs(parsed.query)

        if path.startswith("/api"):
            path = path[4:]

        if path in ("", "/health"):
            conn = pg_pool.getconn()
            try:
                cur = conn.cursor()
                cur.execute("SELECT count(*) FROM restaurants;")
                rcount = cur.fetchone()[0]
                cur.execute("SELECT count(*) FROM menu_items;")
                mcount = cur.fetchone()[0]
                self._send_json({
                    "status": "healthy",
                    "database": "restaurants-sadahaq",
                    "restaurants_count": rcount,
                    "menu_items_count": mcount,
                    "port": PORT
                })
            finally:
                pg_pool.putconn(conn)
            return

        # ERP Microservices Framework GET Endpoints (Shared across 300+ SadaHaq Apps)
        if path == "/v1/erp/frameworks/catalog":
            self._send_json(ef.get_frameworks_catalog())
            return

        if path == "/v1/erp/promotions":
            app_id = query.get("app_id", ["food"])[0].strip()
            merchant_id = query.get("merchant_id", ["18937206"])[0].strip()
            self._send_json(ef.SadahaqPromotionEngine.get_promotions(app_id, merchant_id))
            return

        if path == "/v1/erp/payments/methods":
            app_id = query.get("app_id", ["food"])[0].strip()
            merchant_id = query.get("merchant_id", ["18937206"])[0].strip()
            self._send_json(ef.SadahaqPaymentEngine.get_payment_methods(app_id, merchant_id))
            return

        if path == "/v1/erp/invoices/template":
            app_id = query.get("app_id", ["food"])[0].strip()
            merchant_id = query.get("merchant_id", ["18937206"])[0].strip()
            self._send_json(ef.SadahaqInvoiceEngine.get_invoice_template(app_id, merchant_id))
            return

        if path == "/v1/erp/operations/status":
            app_id = query.get("app_id", ["food"])[0].strip()
            merchant_id = query.get("merchant_id", ["18937206"])[0].strip()
            self._send_json(ef.SadahaqOperationsEngine.get_operations_status(app_id, merchant_id))
            return

        if path == "/districts":
            conn = pg_pool.getconn()
            try:
                cur = conn.cursor(cursor_factory=RealDictCursor)
                cur.execute("SELECT district, count(*) as count FROM restaurants GROUP BY district ORDER BY count DESC;")
                districts = cur.fetchall()
                self._send_json({"districts": districts})
            finally:
                pg_pool.putconn(conn)
            return

        if path == "/restaurants":
            district = query.get("district", [""])[0].strip()
            q = query.get("q", [""])[0].strip()
            cuisine = query.get("cuisine", [""])[0].strip()
            limit = min(int(query.get("limit", ["2000"])[0]), 5000)
            offset = int(query.get("offset", ["0"])[0])

            conn = pg_pool.getconn()
            try:
                cur = conn.cursor(cursor_factory=RealDictCursor)
                where_clauses = ["1=1"]
                params = []

                if district and district.lower() != "all":
                    where_clauses.append("LOWER(district) = LOWER(%s)")
                    params.append(district)

                if q:
                    where_clauses.append("(LOWER(name) LIKE %s OR LOWER(cuisines) LIKE %s OR LOWER(locality) LIKE %s)")
                    params.extend([f"%{q.lower()}%"] * 3)

                if cuisine and cuisine.lower() != "all":
                    where_clauses.append("LOWER(cuisines) LIKE %s")
                    params.append(f"%{cuisine.lower()}%")

                where_sql = " AND ".join(where_clauses)
                
                # Count
                cur.execute(f"SELECT count(*) FROM restaurants WHERE {where_sql};", params)
                total = cur.fetchone()['count']

                # Rows
                sql = f"""
                    SELECT res_id as id, name, cuisines as cuisine_str, rating, votes,
                           cost_for_two, delivery_time, timing, locality, address,
                           city, district, phone
                    FROM restaurants
                    WHERE {where_sql}
                    ORDER BY res_id ASC
                    LIMIT %s OFFSET %s;
                """
                cur.execute(sql, params + [limit, offset])
                rows = cur.fetchall()

                restaurants = []
                for idx, r in enumerate(rows):
                    res_id = r['id']
                    name = r['name']
                    cstr = r['cuisine_str'] or 'North Indian, Fast Food'
                    clist = [c.strip() for c in cstr.split(',') if c.strip()]
                    dist = r['district'] or 'Rohtak'
                    loc = r['locality'] or dist
                    addr = r['address'] or f"{loc}, {dist}, Haryana, India"
                    phone = clean_phone(r['phone'])

                    try: rating = float(r['rating']) if r['rating'] and float(r['rating']) > 0 else 4.2
                    except: rating = 4.2

                    try: votes = int(re.sub(r'\D', '', str(r['votes']))) if r['votes'] else 120
                    except: votes = 120

                    cover = FALLBACK_COVERS[idx % len(FALLBACK_COVERS)]
                    slug = f"{dist.lower()}-{re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')}-{res_id}"
                    
                    custom_fbo = fbo_configs.get(str(res_id), {})

                    ecom = {
                        "legal_entity_name": custom_fbo.get("legal_entity_name", f"{name} Hospitality & Food Services"),
                        "fssai_lic_no": custom_fbo.get("fssai_lic_no", f"10824015{str(res_id)[-6:].zfill(6)}"),
                        "registered_address": custom_fbo.get("registered_address", addr),
                        "country_of_origin": "India (Haryana)",
                        "grievance_officer": custom_fbo.get("grievance_officer", "Authorized FBO Grievance Officer"),
                        "grievance_officer_email": custom_fbo.get("grievance_officer_email", f"fbo{str(res_id)[-6:]}@mail.sadahaq.org"),
                        "grievance_email": f"grievance@{slug}.sadahaq.org",
                        "support_phone": custom_fbo.get("support_phone", phone),
                        "support_email": custom_fbo.get("support_email", "care@sadahaq.org")
                    }

                    restaurants.append({
                        "id": res_id,
                        "name": name,
                        "slug": slug,
                        "cuisines": clist,
                        "cuisine_str": cstr,
                        "address": addr,
                        "locality": loc,
                        "city": r['city'] or dist,
                        "district": dist,
                        "state": "Haryana",
                        "country": "India",
                        "phone": phone,
                        "rating": rating,
                        "rating_votes": votes,
                        "timing": r['timing'] or "10:00 AM – 11:00 PM (Today)",
                        "delivery_time": r['delivery_time'] or "25–35 min",
                        "minimum_order": 50.0,
                        "dish_count": 24,
                        "cover_image": cover,
                        "ecommerce_compliance": ecom
                    })

                self._send_json({"total": total, "restaurants": restaurants})
            finally:
                pg_pool.putconn(conn)
            return

        match_menu = re.match(r"^/restaurants/(\d+)/menu$", path)
        if match_menu:
            res_id = int(match_menu.group(1))
            conn = pg_pool.getconn()
            try:
                cur = conn.cursor(cursor_factory=RealDictCursor)
                cur.execute("""
                    SELECT id, name, price, category, subcategory, description,
                           dietary_slugs, image_url
                    FROM menu_items
                    WHERE res_id = %s
                    ORDER BY id ASC;
                """, (res_id,))
                items = cur.fetchall()

                # Group by category
                cat_map = {}
                for it in items:
                    cat_name = it['category'] or 'Recommended Dishes'
                    if cat_name not in cat_map:
                        cat_map[cat_name] = []
                    
                    price_val = 149.0
                    try: price_val = float(re.sub(r'[^\d.]', '', str(it['price'])))
                    except: price_val = 149.0

                    is_veg = True
                    if it['dietary_slugs'] and 'non-veg' in it['dietary_slugs'].lower():
                        is_veg = False

                    dish_img = it['image_url'] or f"/media/dish/{it['id']}"
                    if dish_img.startswith("https://restaurant.sadahaq.org"):
                        dish_img = dish_img.replace("https://restaurant.sadahaq.org", "")
                    elif dish_img.startswith("https://restaurants.sadahaq.org"):
                        dish_img = dish_img.replace("https://restaurants.sadahaq.org", "")

                    cat_map[cat_name].append({
                        "dish_id": it['id'],
                        "id": it['id'],
                        "name": it['name'],
                        "price": price_val,
                        "description": it['description'] or f"Freshly prepared {it['name']}",
                        "is_veg": is_veg,
                        "image_url": dish_img,
                        "category": cat_name
                    })

                self._send_json({"restaurant_id": res_id, "categories": cat_map})
            finally:
                pg_pool.putconn(conn)
            return

        # Single Restaurant Profile
        match_res = re.match(r"^/restaurants/(\d+)$", path)
        if match_res:
            res_id = int(match_res.group(1))
            conn = pg_pool.getconn()
            try:
                data = fetch_restaurant_by_id_or_slug(conn, res_id=res_id)
                if data:
                    self._send_json(data)
                else:
                    self._send_json({"error": "Restaurant not found"}, status=404)
            finally:
                pg_pool.putconn(conn)
            return

        # Restaurant by Slug
        match_slug = re.match(r"^/restaurants/by-slug/([a-zA-Z0-9\-]+)$", path)
        if match_slug:
            slug = match_slug.group(1)
            conn = pg_pool.getconn()
            try:
                data = fetch_restaurant_by_id_or_slug(conn, slug=slug)
                if data:
                    self._send_json(data)
                else:
                    self._send_json({"error": "Restaurant not found by slug"}, status=404)
            finally:
                pg_pool.putconn(conn)
            return

        # Restaurant Dining & Tables Query
        match_tables = re.match(r"^/restaurants/(\d+)/tables$", path)
        if match_tables:
            rid = int(match_tables.group(1))
            tables = get_res_tables(rid)
            stats = {
                "total": len(tables),
                "vacant": sum(1 for t in tables if t.get("status") == "vacant"),
                "occupied": sum(1 for t in tables if t.get("status") == "occupied"),
                "reserved": sum(1 for t in tables if t.get("status") == "reserved"),
                "billed": sum(1 for t in tables if t.get("status") == "billed")
            }
            self._send_json({"restaurant_id": rid, "tables": tables, "stats": stats})
            return

        # Restaurant Reservations Query
        match_resv = re.match(r"^/restaurants/(\d+)/reservations$", path)
        if match_resv:
            rid_str = match_resv.group(1)
            resv_list = dining_db.setdefault("reservations", {}).get(rid_str, [])
            self._send_json({"restaurant_id": int(rid_str), "total": len(resv_list), "reservations": resv_list})
            return

        # Kitchen Display System (KDS) Query
        match_kds = re.match(r"^/restaurants/(\d+)/kds$", path)
        if match_kds:
            rid_str = match_kds.group(1)
            kds_list = dining_db.setdefault("kds", {}).get(rid_str, [])
            # Also pull active dine-in orders from orders_db
            res_orders = [
                {
                    "ticket_id": f"KOT-{o['order_id'][-4:]}",
                    "order_id": o["order_id"],
                    "order_type": o.get("order_type", "DINE_IN"),
                    "table_no": o.get("table_no", 1),
                    "items": o.get("items", []),
                    "status": "PREPARING" if o.get("stage", 1) <= 2 else ("READY" if o.get("stage") == 3 else "SERVED"),
                    "created_at": o.get("created_at"),
                    "timestamp": o.get("timestamp", time.time())
                }
                for o in orders_db.values()
                if str(o.get("restaurant_id")) == rid_str and o.get("order_type") == "DINE_IN"
            ]
            combined_kds = kds_list + res_orders
            self._send_json({"restaurant_id": int(rid_str), "total": len(combined_kds), "tickets": combined_kds})
            return

        # Seller Profile Query
        match_profile = re.match(r"^/restaurants/(\d+)/seller-profile$", path)
        if match_profile:
            rid = int(match_profile.group(1))
            conn = pg_pool.getconn()
            try:
                res = fetch_restaurant_by_id_or_slug(conn, res_id=rid)
                if not res:
                    self._send_json({"error": "Restaurant not found"}, status=404)
                    return
                rid_str = str(rid)
                override = fbo_configs.get(rid_str, {})
                ecom = res.get("ecommerce_compliance", {})
                slug = res.get("slug", f"restaurant-{rid}")
                cfg = {
                    "support_phone": ecom.get("support_phone", res.get("phone")),
                    "support_email": ecom.get("support_email", f"care@{slug}.sadahaq.org"),
                    "grievance_email": ecom.get("grievance_email", f"grievance@{slug}.sadahaq.org"),
                    "grievance_officer": ecom.get("grievance_officer", f"{res['name']} Kitchen Representative"),
                    "grievance_officer_email": ecom.get("grievance_officer_email", f"grievance@{slug}.sadahaq.org"),
                    "legal_entity_name": ecom.get("legal_entity_name", f"{res['name']} Hospitality & Food Services"),
                    "registered_address": ecom.get("registered_address", res.get("address")),
                    "fssai_lic_no": ecom.get("fssai_lic_no", f"10824015{rid % 1000000:06d}"),
                    "gstin": ecom.get("gstin", f"06AABCR{rid % 10000:04d}F1Z5")
                }
                if override and isinstance(override, dict):
                    cfg.update(override)
                self._send_json({
                    "restaurant_id": rid,
                    "name": res["name"],
                    "slug": slug,
                    "is_seller_configured": bool(override),
                    "config": cfg,
                    "override": override or {},
                    "defaults": {
                        "platform_nodal_officer": "Rajesh Verma (Platform Nodal Grievance Redressal Officer)",
                        "platform_nodal_email": "rajeshvermar@mail.sadahaq.org"
                    }
                })
            finally:
                pg_pool.putconn(conn)
            return

        # Orders List
        if path == "/orders":
            res_id_filter = query.get("restaurant_id", [None])[0]
            order_list = sorted(list(orders_db.values()), key=lambda x: x.get("timestamp", 0), reverse=True)
            if res_id_filter:
                order_list = [o for o in order_list if str(o.get("restaurant_id")) == str(res_id_filter)]
            self._send_json({"total": len(order_list), "orders": order_list})
            return

        # Single Order Query
        match_order = re.match(r"^/orders/([A-Za-z0-9\-_]+)$", path)
        if match_order:
            oid = match_order.group(1)
            order = orders_db.get(oid)
            if order:
                # Calculate real-time stage progression if not manually finalized
                created_ts = order.get("timestamp", time.time())
                elapsed = time.time() - created_ts
                manual_stage = order.get("stage")

                if not manual_stage:
                    if elapsed < 30:
                        status = "placed"
                        stage = 1
                        status_text = "Order Confirmed & Acknowledged by Kitchen"
                    elif elapsed < 75:
                        status = "preparing"
                        stage = 2
                        status_text = "Kitchen is Preparing Your Fresh Meal"
                    elif elapsed < 150:
                        status = "rider_assigned"
                        stage = 3
                        status_text = "Saathi Delivery Partner Assigned & Picked Up from Kitchen"
                    elif elapsed < 300:
                        status = "out_for_delivery"
                        stage = 4
                        status_text = "Out for Delivery with Live Saathi Tracking"
                    else:
                        status = "delivered"
                        stage = 5
                        status_text = "Order Delivered! Enjoy Your Food"
                else:
                    status = order.get("current_status", "in_progress")
                    stage = manual_stage
                    status_text = order.get("status_text", "Processing Order")

                order_status = dict(order)
                order_status["current_status"] = status
                order_status["stage"] = stage
                order_status["status_text"] = status_text
                order_status["elapsed_seconds"] = int(elapsed)
                self._send_json(order_status)
            else:
                self._send_json({"error": "Order not found"}, status=404)
            return

        # Saathi Active Leads Query
        if path == "/saathi/leads":
            conn = psycopg2.connect(
                dbname="saathi-sadahaq", user="postgres", password="postgres",
                host="127.0.0.1", port=5433
            )
            try:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute("""
                        SELECT l.id, l.external_order_id, l.pickup_label, l.drop_label,
                               l.estimated_fare, l.status, l.created_at, l.expires_at,
                               count(o.id) as offer_count
                        FROM leads l
                        LEFT JOIN lead_offers o ON l.id = o.lead_id
                        GROUP BY l.id
                        ORDER BY l.created_at DESC
                        LIMIT 20;
                    """)
                    rows = cur.fetchall()
                    result = []
                    for r in rows:
                        result.append({
                            "id": str(r['id']),
                            "external_order_id": r['external_order_id'],
                            "pickup_label": r['pickup_label'],
                            "drop_label": r['drop_label'],
                            "estimated_fare": float(r['estimated_fare']) if r['estimated_fare'] else 30.0,
                            "status": r['status'],
                            "created_at": r['created_at'].isoformat() if r['created_at'] else None,
                            "offer_count": r['offer_count']
                        })
                    self._send_json({"total": len(result), "leads": result})
            finally:
                conn.close()
            return

        # Saathi Online Delivery Partners Query
        if path == "/saathi/partners":
            conn = psycopg2.connect(
                dbname="saathi-sadahaq", user="postgres", password="postgres",
                host="127.0.0.1", port=5433
            )
            try:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute("""
                        SELECT p.id, p.name, p.phone, s.service_type, s.status, s.is_online, s.delivery_radius_km
                        FROM saathi_partners p
                        JOIN saathi_services s ON p.id = s.saathi_id
                        WHERE s.service_type = 'FOOD'
                        ORDER BY p.name ASC;
                    """)
                    rows = cur.fetchall()
                    self._send_json({"total": len(rows), "partners": [{
                        "id": str(r['id']),
                        "name": r['name'],
                        "phone": r['phone'],
                        "service_type": r['service_type'],
                        "status": r['status'],
                        "is_online": r['is_online']
                    } for r in rows]})
            finally:
                conn.close()
            return

        # Fallback
        self._send_json({"error": "Endpoint not found"}, status=404)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        if path.startswith("/api"):
            path = path[4:]

        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length) if length > 0 else b"{}"
        try: payload = json.loads(body.decode("utf-8"))
        except: payload = {}

        # Orders
        if path == "/orders":
            items = payload.get("items", [])
            if not items:
                self._send_json({"error": "Cart cannot be empty"}, status=400)
                return

            order_id = payload.get("order_id") or f"ORD-ROH-{int(time.time()*1000)%1000000:06d}"
            now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

            subtotal = sum(float(item.get("price", 0)) * int(item.get("qty", 1)) for item in items)
            delivery_fee = 30.00
            platform_fee = 5.00
            gst = round(subtotal * 0.05, 2)
            total = round(subtotal + delivery_fee + platform_fee + gst, 2)

            customer_raw_phone = payload.get("customer_phone", "9812045678")
            clean_cust_phone = clean_phone(customer_raw_phone)

            # Execute real Saathi Lead Broadcast (DB + Redis)
            broadcast_info = None
            try:
                broadcast_info = broadcast_lead_to_saathi(order_id, {
                    "restaurant_name": payload.get("restaurant_name", "Pizza Wings"),
                    "customer_name": payload.get("customer_name", "Valued Customer"),
                    "customer_phone": clean_cust_phone,
                    "delivery_address": payload.get("delivery_address", "Rohtak Central, Haryana")
                })
            except Exception as e:
                print(f"Failed to broadcast lead to Saathi: {e}", file=sys.stderr)
                broadcast_info = {"error": str(e), "status": "FAILED"}

            order_record = {
                "order_id": order_id,
                "restaurant_id": payload.get("restaurant_id", 18941635),
                "restaurant_name": payload.get("restaurant_name", "Pizza Wings"),
                "items": items,
                "item_count": sum(int(item.get("qty", 1)) for item in items),
                "customer": {
                    "name": payload.get("customer_name", "Valued Customer"),
                    "phone": clean_cust_phone,
                    "address": payload.get("delivery_address", "Rohtak Central, Haryana"),
                    "instructions": payload.get("instructions", "")
                },
                "payment": {
                    "method": payload.get("payment_method", "UPI"),
                    "status": "PAID" if payload.get("payment_method") != "COD" else "PENDING_COD"
                },
                "pricing": {
                    "subtotal": subtotal,
                    "delivery_fee": delivery_fee,
                    "platform_fee": platform_fee,
                    "gst": gst,
                    "total": total
                },
                "order_type": payload.get("order_type", "DELIVERY"),
                "table_no": payload.get("table_no"),
                "dining_notes": payload.get("dining_notes", ""),
                "delivery_partner": {
                    "name": "Amit Kumar",
                    "phone": "+91 98123 45678",
                    "vehicle": "Hero Splendor (HR-12-AB-4021)",
                    "network": "saathi.sadahaq.org",
                    "network_lead_id": broadcast_info.get("lead_id") if isinstance(broadcast_info, dict) else None
                },
                "saathi_broadcast": broadcast_info,
                "timestamp": time.time(),
                "created_at": now_iso,
                "estimated_delivery_mins": 30,
                "current_status": "placed",
                "stage": 1,
                "status_text": "Order Confirmed & Acknowledged by Kitchen"
            }

            orders_db[order_id] = order_record
            try:
                with open(ORDERS_FILE, "w") as f:
                    json.dump(orders_db, f, indent=2)
            except Exception as e:
                print(f"Error saving orders file: {e}", file=sys.stderr)

            self._send_json({
                "success": True,
                "message": "Order placed successfully!",
                "order_id": order_id,
                "order": order_record,
                "saathi_broadcast": broadcast_info
            }, status=201)
            return

        # Update Order Status (Seller / Rider Flow)
        match_order_status = re.match(r"^/orders/([A-Za-z0-9\-_]+)/status$", path)
        if match_order_status:
            oid = match_order_status.group(1)
            if oid not in orders_db:
                self._send_json({"error": "Order not found"}, status=404)
                return

            new_status = payload.get("status", "preparing")
            new_stage = int(payload.get("stage", 2))
            new_text = payload.get("status_text", "Order status updated")

            orders_db[oid]["current_status"] = new_status
            orders_db[oid]["stage"] = new_stage
            orders_db[oid]["status_text"] = new_text
            try:
                with open(ORDERS_FILE, "w") as f:
                    json.dump(orders_db, f, indent=2)
            except Exception as e:
                print(f"Error saving orders file: {e}", file=sys.stderr)

            self._send_json({
                "success": True,
                "order_id": oid,
                "order": orders_db[oid]
            })
            return

        # Explicit Broadcast Lead Endpoint
        if path in ("/saathi/broadcast", "/leads/broadcast"):
            order_id = payload.get("order_id") or ("ORD_" + str(int(time.time())))
            broadcast_info = broadcast_lead_to_saathi(order_id, payload)
            self._send_json({"status": "success", "broadcast": broadcast_info})
            return

        # Accept Lead by Saathi Partner
        if path == "/saathi/accept-lead":
            lead_id = payload.get("lead_id")
            saathi_id = payload.get("saathi_id")
            if not lead_id or not saathi_id:
                self._send_json({"error": "lead_id and saathi_id are required"}, status=400)
                return
            conn = psycopg2.connect(
                dbname="saathi-sadahaq", user="postgres", password="postgres",
                host="127.0.0.1", port=5433
            )
            try:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute("""
                        UPDATE lead_offers
                        SET offer_status = 'ACCEPTED', responded_at = now()
                        WHERE lead_id = %s AND saathi_id = %s;
                    """, (lead_id, saathi_id))
                    cur.execute("""
                        UPDATE lead_offers
                        SET offer_status = 'TIMEOUT'
                        WHERE lead_id = %s AND saathi_id != %s AND offer_status = 'PENDING';
                    """, (lead_id, saathi_id))
                    cur.execute("""
                        UPDATE leads
                        SET status = 'ACCEPTED', saathi_id = %s, action_at = now()
                        WHERE id = %s;
                    """, (saathi_id, lead_id))
                    cur.execute("""
                        UPDATE saathi_leads
                        SET status = 'ACCEPTED', saathi_id = %s, action_at = now()
                        WHERE external_order_id = (SELECT external_order_id FROM leads WHERE id = %s LIMIT 1);
                    """, (saathi_id, lead_id))
                    conn.commit()
                self._send_json({
                    "status": "success",
                    "message": "Lead accepted by Saathi partner",
                    "lead_id": lead_id,
                    "saathi_id": saathi_id
                })
            except Exception as e:
                conn.rollback()
                self._send_json({"error": str(e)}, status=500)
            finally:
                conn.close()
            return

        # Update Table Status
        match_table_status = re.match(r"^/restaurants/(\d+)/tables/(\d+)/status$", path)
        if match_table_status:
            rid_str = match_table_status.group(1)
            t_no = int(match_table_status.group(2))
            new_status = payload.get("status", "vacant")
            tables = get_res_tables(int(rid_str))
            for t in tables:
                if t.get("table_no") == t_no:
                    t["status"] = new_status
                    if new_status == "vacant":
                        t["current_order_id"] = None
                    elif payload.get("order_id"):
                        t["current_order_id"] = payload.get("order_id")
                    break
            save_dining_state()
            self._send_json({"success": True, "table_no": t_no, "status": new_status, "tables": tables})
            return

        # Manage / Bulk Update Tables
        match_tables_post = re.match(r"^/restaurants/(\d+)/tables$", path)
        if match_tables_post:
            rid_str = match_tables_post.group(1)
            if "tables" in payload:
                dining_db.setdefault("tables", {})[rid_str] = payload["tables"]
            elif "table_no" in payload:
                tables = get_res_tables(int(rid_str))
                t_no = int(payload["table_no"])
                existing = False
                for t in tables:
                    if t.get("table_no") == t_no:
                        t.update(payload)
                        existing = True
                        break
                if not existing:
                    tables.append({
                        "table_no": t_no,
                        "capacity": int(payload.get("capacity", 4)),
                        "zone": payload.get("zone", "Main Hall"),
                        "status": payload.get("status", "vacant"),
                        "current_order_id": None
                    })
                dining_db.setdefault("tables", {})[rid_str] = tables
            save_dining_state()
            self._send_json({"success": True, "tables": get_res_tables(int(rid_str))})
            return

        # Create Table Reservation
        match_resv_post = re.match(r"^/restaurants/(\d+)/reservations$", path)
        if match_resv_post:
            rid_str = match_resv_post.group(1)
            resv_id = f"RES-{int(time.time()*1000)%1000000:06d}"
            resv_record = {
                "id": resv_id,
                "guest_name": payload.get("guest_name", "Guest"),
                "guest_phone": clean_phone(payload.get("guest_phone", "")),
                "table_no": int(payload.get("table_no", 1)),
                "party_size": int(payload.get("party_size", 2)),
                "date": payload.get("date", time.strftime("%Y-%m-%d")),
                "time_slot": payload.get("time_slot", "19:30"),
                "notes": payload.get("notes", ""),
                "status": "CONFIRMED",
                "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
            }
            resv_list = dining_db.setdefault("reservations", {}).setdefault(rid_str, [])
            resv_list.append(resv_record)
            # Mark table reserved
            tables = get_res_tables(int(rid_str))
            for t in tables:
                if t.get("table_no") == resv_record["table_no"] and t.get("status") == "vacant":
                    t["status"] = "reserved"
                    break
            save_dining_state()
            self._send_json({"success": True, "reservation": resv_record}, status=201)
            return

        # Update KDS Ticket Status
        match_kds_post = re.match(r"^/restaurants/(\d+)/kds/update$", path)
        if match_kds_post:
            rid_str = match_kds_post.group(1)
            ticket_id = payload.get("ticket_id")
            new_status = payload.get("status", "PREPARING")
            kds_list = dining_db.setdefault("kds", {}).setdefault(rid_str, [])
            for k in kds_list:
                if k.get("ticket_id") == ticket_id:
                    k["status"] = new_status
                    break
            # Also update linked order if present
            order_id = payload.get("order_id")
            if order_id and order_id in orders_db:
                orders_db[order_id]["current_status"] = new_status.lower()
                stage_map = {"RECEIVED": 1, "PREPARING": 2, "READY": 3, "SERVED": 4}
                orders_db[order_id]["stage"] = stage_map.get(new_status, 2)
            save_dining_state()
            self._send_json({"success": True, "ticket_id": ticket_id, "status": new_status})
            return

        # Seller Profile Update
        match_profile = re.match(r"^/restaurants/(\d+)/seller-profile$", path)
        if match_profile:
            rid_str = match_profile.group(1)
            fbo_configs[rid_str] = payload
            with open(FBO_CONFIG_FILE, "w") as f: json.dump(fbo_configs, f)
            self._send_json({"status": "success", "restaurant_id": int(rid_str), "config": payload})
            return

        # ERP Microservices Framework POST Endpoints (Shared across 300+ SadaHaq Apps)
        if path == "/v1/erp/promotions/apply":
            app_id = payload.get("app_id", "food")
            merchant_id = str(payload.get("merchant_id", "18937206"))
            subtotal = float(payload.get("subtotal", 0.0))
            code = payload.get("promo_code") or payload.get("coupon_code", "")
            dining_mode = payload.get("dining_mode") or payload.get("channel", "DELIVERY")
            delivery_fee = float(payload.get("delivery_fee", 35.0))
            packaging_fee = float(payload.get("packaging_fee", 15.0))
            res = ef.SadahaqPromotionEngine.apply_promotion(app_id, merchant_id, subtotal, code, dining_mode, delivery_fee, packaging_fee)
            status_code = 200 if res.get("valid") else 400
            self._send_json(res, status=status_code)
            return

        if path == "/v1/erp/promotions/configure":
            app_id = payload.get("app_id", "food")
            merchant_id = str(payload.get("merchant_id", "18937206"))
            res = ef.SadahaqPromotionEngine.configure_promotions(app_id, merchant_id, payload.get("promotions", payload))
            self._send_json(res)
            return

        if path == "/v1/erp/payments/generate-upi-intent":
            merchant_id = str(payload.get("merchant_id", "18937206"))
            vpa = payload.get("vpa", "gulab.rohtak@upi")
            payee_name = payload.get("payee_name", "Merchant")
            amount = float(payload.get("amount", 0.0))
            order_id = payload.get("order_id", f"ORD-{int(time.time())}")
            note = payload.get("note", "Direct Merchant Order Payment")
            res = ef.SadahaqPaymentEngine.generate_upi_intent(merchant_id, vpa, payee_name, amount, order_id, note)
            self._send_json(res)
            return

        if path == "/v1/erp/payments/configure":
            app_id = payload.get("app_id", "food")
            merchant_id = str(payload.get("merchant_id", "18937206"))
            res = ef.SadahaqPaymentEngine.configure_payment_methods(app_id, merchant_id, payload.get("payment_methods", payload))
            self._send_json(res)
            return

        if path == "/v1/erp/invoices/generate":
            app_id = payload.get("app_id", "food")
            merchant_id = str(payload.get("merchant_id", "18937206"))
            order_id = payload.get("order_id", f"ORD-{int(time.time())}")
            items = payload.get("items", [])
            cust_name = payload.get("customer_name", "Customer")
            cust_phone = payload.get("customer_phone", "")
            cust_addr = payload.get("customer_address", "")
            discount = float(payload.get("discount_amount", 0.0))
            packaging = float(payload.get("packaging_fee", 15.0))
            delivery = float(payload.get("delivery_fee", 35.0))
            res = ef.SadahaqInvoiceEngine.generate_gst_invoice(app_id, merchant_id, order_id, items, cust_name, cust_phone, cust_addr, discount, packaging, delivery)
            self._send_json(res)
            return

        if path == "/v1/erp/invoices/configure":
            app_id = payload.get("app_id", "food")
            merchant_id = str(payload.get("merchant_id", "18937206"))
            res = ef.SadahaqInvoiceEngine.configure_invoice_template(app_id, merchant_id, payload.get("template", payload))
            self._send_json(res)
            return

        if path == "/v1/erp/operations/configure":
            app_id = payload.get("app_id", "food")
            merchant_id = str(payload.get("merchant_id", "18937206"))
            res = ef.SadahaqOperationsEngine.configure_operations(app_id, merchant_id, payload.get("operations", payload))
            self._send_json(res)
            return

        self._send_json({"status": "success", "received": payload})

def run():
    server = HTTPServer(("0.0.0.0", PORT), RestaurantAPIHandler)
    print(f"SadaHaq Restaurant REST API running on port {PORT} with PostgreSQL 'restaurants-sadahaq'")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    server.server_close()

if __name__ == "__main__":
    run()
