# SadaHaq Restaurant & Food Delivery Ecosystem

Welcome to the **SadaHaq Restaurant & Food Delivery Microservices Platform**, deployed on virtual machine `digital-haryana` (`91.99.28.36`). This document is the definitive master runbook and architecture specification for **Google AI Studio**, external developers, and autonomous engineering agents continuing development on this platform.

---

## 1. System Overview & Core Architecture

The SadaHaq food delivery platform provides an end-to-end multi-tenant marketplace where citizens can discover restaurants, order from dedicated restaurant storefronts, and have orders dispatched in real time to the Saathi delivery network.

### Live Production URLs
- **Main Restaurant Marketplace**: [https://restaurant.sadahaq.org](https://restaurant.sadahaq.org) (and [https://restaurants.sadahaq.org](https://restaurants.sadahaq.org))
- **Dedicated Storefront Prototype**: [https://pizzawings.sadahaq.org](https://pizzawings.sadahaq.org) (Pizza Wings, Rohtak)
- **Saathi Rider & Dispatch Network**: [https://saathi.sadahaq.org](https://saathi.sadahaq.org)

```
+-------------------------------------------------------------------------+
|                        Client Web Browsers                              |
|   https://restaurant.sadahaq.org  |  https://pizzawings.sadahaq.org     |
+--------------------+--------------------------------+-------------------+
                     |                                |
                     v                                v
+-------------------------------------------------------------------------+
|                      Nginx Reverse Proxy & SSL                          |
|             (/etc/nginx/sites-available/pizzawings.sadahaq.org)         |
+--------------------+--------------------------------+-------------------+
                     | /api/*                         | static files
                     v                                v
+------------------------------------+   +--------------------------------+
|  SadaHaq Restaurant REST API       |   | Static Single-Page Storefront  |
|  Port 8095 (systemd Python engine) |   | /var/www/pizzawings.sadahaq.org|
+--------------------+---------------+   +--------------------------------+
                     |
       +-------------+-------------+
       |                           |
       v                           v
+-------------------------+ +---------------------------------------------+
| PostgreSQL (Port 5433)  | | Redis Pub/Sub (Port 6379)                   |
| db: restaurants-sadahaq | | channel: saathi:broadcast                   |
| (12,883 restaurants,    | | channel: broadcast:zone:rohtak              |
|  171 menu items, orders)| +----------------------+----------------------+
+-------------------------+                        |
       |                                           |
       v                                           v
+-------------------------------------------------------------------------+
|                   Saathi Dispatch Engine (saathi-sadahaq)               |
|      Leads broadcasted to riders, live fulfillment tracking             |
+-------------------------------------------------------------------------+
```

---

## 2. Microservices Catalog & Infrastructure Registry

The following table lists all active microservices running on this VM:

| Service Name | Port(s) | Runtime / Engine | System Unit / Container | Description |
| :--- | :--- | :--- | :--- | :--- |
| **Restaurant REST API** | `8095` | Python 3.11 / psycopg2 | `sadahaq-restaurant-api.service` | Menu catalog, cart validation, order placement, Saathi lead insertion |
| **Saathi Dispatch Engine** | `Internal` | Python / Node.js | `saathicyberscape.service` | Rider assignment, delivery dispatch, lead lifecycle |
| **Order Service** | `3004` | Node.js (Docker) | `sadahaq-order-service` | Central order state machine & lifecycle management |
| **Verification Service** | `3007` | Node.js (Docker) | `sadahaq-verification-service` | OTP, phone verification, seller KYC |
| **Society Service** | `3009` | Node.js (Docker) | `sadahaq-society-service` | Residential societies & gated community deliveries |
| **Notification Service**| `3010` | Node.js (Docker) | `sadahaq-notification-service` | SMS, WhatsApp, WebPush, and email dispatch queues |
| **AI Microservice** | `3011` | Python (Docker) | `sadahaq-ai-service` | LLM conversational ordering & automated customer support |
| **Typesense Search** | `8108` | Typesense (Docker) | `sadahaq-typesense` | Fast search across 12,883 restaurants and dishes |
| **Keycloak IAM** | `8080` | Java Quarkus (Docker) | `sadahaq-keycloak` | OAuth2 / OIDC authentication & user identity |
| **Open Policy Agent** | `8181` | OPA (Docker) | `sadahaq-opa` | Fine-grained RBAC & ABAC policy enforcement |
| **Kong API Gateway** | `8000/8001` | Kong (Docker) | `sadahaq-kong` | Edge API routing, rate limiting, and SSL termination |
| **Redis Cache & PubSub**| `6379` | Redis 7 (Docker) | `sadahaq-redis` | Broadcast channels for Saathi rider delivery alerts |
| **Apache Kafka** | `9092` | Kafka (Docker) | `sadahaq-kafka` | Event streaming bus for asynchronous order pipelines |
| **Kafka UI** | `8090` | Kafka UI (Docker) | `sadahaq-kafka-ui` | Web inspection dashboard for Kafka topics and consumer groups |
| **Unified Portal Engine**| `3000` | Node.js / Systemd | `sadahaq-unified-portal.service`| Multi-app citizen portal engine |
| **User Management** | `3002` | Node.js / Systemd | `sadahaq-user-management.service`| Citizen profile management and session store |
| **Media Service** | `3008` | Python / Systemd | `sadahaq-media.service` | Dish photographs and restaurant media asset storage |
| **Onboarding Service** | `3005` | Python / Systemd | `sadahaq-onboarding-service.service` | Restaurant FBO and merchant registration |
| **Seller Frontend** | `3003` | Next.js / Systemd | `sadahaq-seller-frontend.service`| Merchant portal for managing menus and orders |
| **Mail Server** | `25, 465, 587, 993` | Postfix/Dovecot | `sadahaq-mailserver` | Secure transactional mail server |
| **Roundcube Webmail** | `8085` | PHP (Docker) | `sadahaq-roundcube` | Webmail interface |

---

## 3. Database Architecture & PostgreSQL Schema

PostgreSQL runs on port **5433** (`127.0.0.1:5433`) under user `postgres`.

### Database: `restaurants-sadahaq`
Contains the master merchant catalog, dish menus, and customer orders.

- **`restaurants` Table**:
  - `id`: Unique restaurant ID (e.g., `12480` for Pizza Wings).
  - `name`: Business name.
  - `cuisine`: Array of cuisines (e.g., `["Pizza", "Fast Food", "Beverages"]`).
  - `rating`: Customer rating (e.g., `4.2`).
  - `delivery_time_min`: Estimated delivery turnaround (e.g., `30`).
  - `price_for_two`: Average cost for two people.
  - `address`, `city`, `pincode`, `latitude`, `longitude`: Geocoding coordinates.
  - `is_active`: Boolean flag indicating whether ordering is enabled.

- **`dishes` Table**:
  - `id`: Unique dish ID.
  - `restaurant_id`: Foreign key referencing `restaurants(id)`.
  - `name`: Item name (e.g., `Farmhouse Special Pizza`, `Spicy Chicken Wings`).
  - `category`: Menu group (e.g., `Pizzas`, `Sides & Wings`, `Beverages`).
  - `price`: Retail price in INR.
  - `is_veg`: Boolean flag (`true` for vegetarian, `false` for non-vegetarian).
  - `description`: Dish ingredient notes and preparation details.
  - `image_url`: Media link or placeholder.
  - `is_available`: Stock status.

- **`restaurant_orders` Table**:
  - `id`: Primary key serial.
  - `order_id`: Public unique order reference (e.g., `ORD-1765952400-A1B2`).
  - `restaurant_id`: Restaurant reference.
  - `customer_name`: Name of customer.
  - `customer_phone`: Contact telephone number.
  - `delivery_address`: Street delivery address.
  - `subtotal`: Net items price in INR.
  - `delivery_fee`: Delivery charge (typically INR 35).
  - `total_amount`: Final payable total in INR.
  - `status`: Order status (`placed`, `preparing`, `dispatched`, `delivered`).
  - `created_at`: Timestamp.

- **`order_items` Table**:
  - `id`: Primary key serial.
  - `order_id`: Public order reference.
  - `dish_name`: Name of ordered item.
  - `quantity`: Number of portions ordered.
  - `unit_price`: Item rate in INR.
  - `total_price`: Line item total.

### Database: `saathi-sadahaq`
Contains the live dispatch fleet and delivery lead distribution queue.

- **`leads` Table**:
  - `id`: Unique dispatch lead identifier (e.g., `LEAD-ORD-1765952400-A1B2`).
  - `user_id`: Reference to customer / merchant account.
  - `title`: Lead banner (e.g., `Food Delivery - Pizza Wings -> Sector 14`).
  - `category`: Fixed to `'food_delivery'`.
  - `zone`: Geographical delivery zone (e.g., `'rohtak'`).
  - `reward`: Payout amount for the delivery partner (e.g., `35.00`).
  - `payload`: JSONB payload containing restaurant name, customer address, items list, and tracking coordinates.
  - `status`: Lifecycle state (`'open'`, `'claimed'`, `'picked_up'`, `'delivered'`).
  - `created_at`: Broadcast timestamp.

- **`saathi_leads` & `lead_offers`**:
  - Tracks individual rider assignments, offers, and delivery confirmations.

---

## 4. REST API Specification (Port 8095)

The primary REST API engine is located at:
`/var/www/restaurant.sadahaq.org/services/restaurant-api/server_postgres.py`

### Endpoints

#### 1. `GET /api/health`
Checks server vitality and PostgreSQL database connection.
```json
{
  "status": "healthy",
  "database": "connected",
  "service": "SadaHaq Restaurant REST API"
}
```

#### 2. `GET /api/restaurants`
Returns list of restaurants.
- **Parameters**: `limit` (default 50), `offset` (default 0).
```json
{
  "count": 50,
  "total": 12883,
  "restaurants": [
    {
      "id": 12480,
      "name": "Pizza Wings",
      "cuisine": ["Pizza", "Fast Food"],
      "rating": 4.2,
      "delivery_time": 30,
      "price_for_two": 350,
      "city": "Rohtak",
      "store_url": "https://pizzawings.sadahaq.org"
    }
  ]
}
```

#### 3. `GET /api/restaurants/<id>/menu`
Returns all active dishes for a specific restaurant grouped by category.
```json
{
  "restaurant": {
    "id": 12480,
    "name": "Pizza Wings",
    "cuisine": ["Pizza", "Fast Food", "Beverages"],
    "rating": 4.2,
    "delivery_time": 30
  },
  "menu_count": 171,
  "dishes": [
    {
      "id": 1,
      "name": "Margherita Pizza",
      "category": "Pizzas",
      "price": 189.0,
      "is_veg": true,
      "description": "Classic cheese single topping pizza with rich mozzarella"
    }
  ]
}
```

#### 4. `POST /api/orders`
Places a new order, commits to `restaurant_orders` and `order_items`, and broadcasts a delivery lead into `saathi-sadahaq`.
- **Request Body**:
```json
{
  "restaurant_id": 12480,
  "customer_name": "Ramesh Kumar",
  "customer_phone": "9812345678",
  "delivery_address": "House 142, Sector 14, Rohtak",
  "delivery_fee": 35,
  "items": [
    {
      "name": "Farmhouse Special Pizza",
      "price": 289,
      "quantity": 1
    },
    {
      "name": "Garlic Breadsticks",
      "price": 99,
      "quantity": 2
    }
  ]
}
```
- **Response Body**:
```json
{
  "status": "success",
  "order_id": "ORD-1765952400-A1B2",
  "lead_id": "LEAD-ORD-1765952400-A1B2",
  "subtotal": 487.0,
  "delivery_fee": 35.0,
  "total_amount": 522.0,
  "saathi_broadcast": true,
  "message": "Order placed successfully and broadcast to Saathi delivery fleet"
}
```

#### 5. `GET /api/orders/<order_id>/status`
Returns real-time status of an order and its associated Saathi delivery lead.
```json
{
  "order_id": "ORD-1765952400-A1B2",
  "status": "placed",
  "delivery_status": "open",
  "assigned_rider": null,
  "estimated_delivery_min": 30
}
```

---

## 5. End-to-End Customer Order Flow

1. **Marketplace Discovery**:
   - Customer opens `https://restaurant.sadahaq.org`.
   - The Swiggy-style landing page renders restaurant cards loaded from `data/restaurants.json` (exported from PostgreSQL).
   - Clicking on **Pizza Wings** triggers `window.open("https://pizzawings.sadahaq.org", "_blank")`.

2. **Dedicated Storefront Shopping**:
   - Browser navigates to `https://pizzawings.sadahaq.org`.
   - Storefront frontend issues an asynchronous `fetch('/api/restaurants/12480/menu')`.
   - Nginx transparently proxies `/api/` to `http://127.0.0.1:8095/api/`.
   - 171 authentic dishes are rendered into categories with search, veg/non-veg toggle, and animated cart drawer.

3. **Cart & Order Submission**:
   - Customer adjusts quantities and clicks **Place Order**.
   - Frontend sends order JSON payload to `POST /api/orders`.
   - REST API generates order ID, computes financial totals, commits records, and creates a lead in `saathi-sadahaq` database.

4. **Saathi Rider Dispatch**:
   - Redis publishes event to channel `saathi:broadcast`.
   - Delivery partners active on `https://saathi.sadahaq.org` receive instant alert in their dispatch feed.
   - Rider claims the delivery lead, picks up order from Pizza Wings, and completes delivery using customer verification OTP.

---

## 6. AI Studio Runbook: Replicating Subdomains for New Restaurants

To replicate a dedicated online storefront (e.g., `https://<storename>.sadahaq.org`) for any other restaurant from the 12,883 catalog, follow these exact steps:

### Step 1: Query Restaurant ID in PostgreSQL
```bash
psql -h 127.0.0.1 -p 5433 -U postgres -d restaurants-sadahaq -c \
  "SELECT id, name, city, rating FROM restaurants WHERE name ILIKE '%burger%' LIMIT 5;"
```
Note the target `id` (for example, `12510`).

### Step 2: Create Web Root from Template
```bash
mkdir -p /var/www/<storename>.sadahaq.org
cp -r /var/www/restaurant.sadahaq.org/stores/pizzawings/* /var/www/<storename>.sadahaq.org/
```

### Step 3: Configure Store ID & Branding in index.html
Edit `/var/www/<storename>.sadahaq.org/index.html`:
```javascript
const RESTAURANT_ID = 12510; // Set to target restaurant ID
const RESTAURANT_NAME = "Burger Club"; // Set display brand name
```

### Step 4: Configure Nginx Virtual Host
Create `/etc/nginx/sites-available/<storename>.sadahaq.org`:
```nginx
server {
    listen 80;
    server_name <storename>.sadahaq.org;

    root /var/www/<storename>.sadahaq.org;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:8095/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### Step 5: Enable Nginx Configuration and Reload
```bash
ln -sf /etc/nginx/sites-available/<storename>.sadahaq.org /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

### Step 6: Provision SSL Certificate
```bash
certbot --nginx -d <storename>.sadahaq.org --non-interactive --agree-tos -m admin@sadahaq.org
```

---

## 7. Service Management Runbook

### Restart Restaurant REST API
```bash
systemctl daemon-reload
systemctl restart sadahaq-restaurant-api.service
systemctl status sadahaq-restaurant-api.service --no-pager
```

### Inspect REST API Logs
```bash
journalctl -u sadahaq-restaurant-api.service -n 50 --no-pager -f
```

### Inspect Docker Microservices
```bash
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
docker logs -f sadahaq-order-service
docker logs -f sadahaq-ai-service
```

---

## 8. Git Repository & Multi-Account Synchronization Guide

### Current Repository Configuration
- **Primary Repository**: [https://github.com/sadahaqtrustrohtak2/restaurants.sadahaq.org](https://github.com/sadahaqtrustrohtak2/restaurants.sadahaq.org)
  - Remote name: `origin`
  - Current Branch: `main`
  - Authentication: Validated on VM via Personal Access Token (`ghp_...`) and SSH key (`~/.ssh/github_sadahaqtrustrohtak2`).
- **Target Organization Repository**: [https://github.com/Sadahaqtrust/restaurant-sadahaq](https://github.com/Sadahaqtrust/restaurant-sadahaq)
  - Remote name: `sadahaqtrust`
  - Target URL: `git@github.com:Sadahaqtrust/restaurant-sadahaq.git`

### Synchronizing with `Sadahaqtrust`
When pushing commits to `Sadahaqtrust/restaurant-sadahaq.git`, GitHub requires write authorization for user `sadahaqtrustrohtak2`.

#### Authorization Option A: Grant Collaborator Write Access (Recommended)
1. Log into GitHub as user **`Sadahaqtrust`**.
2. Navigate to `https://github.com/Sadahaqtrust/restaurant-sadahaq/settings/access`.
3. Click **Add people** and invite collaborator **`sadahaqtrustrohtak2`** with **Write** or **Admin** permissions.
4. Accept the invitation.
5. Push changes from the server:
   ```bash
   cd /var/www/restaurant.sadahaq.org
   git push sadahaqtrust main
   ```

#### Authorization Option B: Add `Sadahaqtrust` Personal Access Token (PAT)
1. Create a fine-grained or classic PAT with `repo` scope under the **`Sadahaqtrust`** account.
2. Update git remote on this VM:
   ```bash
   cd /var/www/restaurant.sadahaq.org
   git remote set-url sadahaqtrust https://<SADAHAQTRUST_PAT>@github.com/Sadahaqtrust/restaurant-sadahaq.git
   git push sadahaqtrust main
   ```

---

## 9. Governance & Coding Standards
All developers and autonomous agents contributing to SadaHaq repositories must strictly observe:
1. **Zero Mocked Endpoints**: Every endpoint must interact with real PostgreSQL databases, real files, or real microservices.
2. **Strict Multi-Tenant Isolation**: Never hardcode demo credentials, phone numbers, or single-user identities into public endpoints.
3. **UI Theme Compliance**: Adhere to SadaHaq warm palette (Cream `#FFF8F0`, Gold `#D4AF37`, Warm Brown `#2C1810`, Terracotta `#C85A32`, Deep Green `#197D09`).
4. **Bilingual UI Guidelines**: When Hindi mode is active, the brand name is strictly `साद्दाहक` and all UI labels must be authentic Devanagari.
