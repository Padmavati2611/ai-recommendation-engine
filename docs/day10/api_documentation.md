# Day 10 — Backend Development and API Integration

## 1. Overview

Day 10 connects the existing React/Vite frontend and the Node.js/Express backend through a single documented REST API backed by SQLite. The existing hybrid recommendation engine, analytics dashboard, shopping assistant, wishlist, and all Day 9 features are preserved.

- Backend runtime: Node.js + TypeScript executed with `tsx`
- HTTP framework: Express
- Database: SQLite via Node's built-in `node:sqlite` (`DatabaseSync`)
- Database file: `data/recommendations.db` (single database, no second database created)
- Frontend: React + TypeScript + Vite, served by the same Express server in development and production

## 2. Backend Folder Structure

```text
ai-recommendation-engine/
├── backend/
│   ├── database.js        # SQLite connection, schema init, parameterized CRUD helpers
│   ├── schema.sql         # users, items, interactions, app_metrics tables + indexes
│   ├── app/               # Legacy optional FastAPI scaffold (not used by the Node runtime)
│   └── .env.example
├── server/
│   ├── analytics.ts       # CTR, Precision@K, Recall@K, coverage metrics
│   ├── assistant.ts       # Gemini / catalog fallback shopping assistant
│   ├── cache.ts           # In-memory recommendation cache with TTL + invalidation
│   ├── data.ts            # Curated seed catalog + personas + seed interactions
│   ├── recommender.ts     # Hybrid recommender used by all recommendation endpoints
│   ├── storage.ts         # SQLite integration layer used by the Express API
│   └── types.ts           # Shared backend TypeScript types
├── docs/
│   ├── day9/database_documentation.md
│   └── day10/api_documentation.md   # This document
├── src/                   # React frontend (existing UI preserved)
├── data/recommendations.db          # SQLite DB (auto-created, gitignored)
├── server.ts              # Express app, all API routes, /docs page, Vite integration
├── package.json
└── README.md
```

## 3. API Endpoint List

Base URL: `http://localhost:3000`

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Backend + SQLite health, DB counts, cache stats. Alias: `/health` |
| GET | `/api/items` | Retrieve all items from SQLite. Alias: `/api/db/items` |
| POST | `/api/items` | Create a new item in SQLite. Alias: `/api/db/items` |
| PUT | `/api/items/:id` | Update item fields. Alias: `/api/db/items/:id` |
| DELETE | `/api/items/:id` | Delete an item safely (FK cascade removes its interactions) |
| POST | `/api/interactions` | Save `view`, `click`, `like`, `rating`, `add_to_cart`, or `purchase` |
| GET | `/api/interactions/:userId` | Retrieve interaction history for a user |
| DELETE | `/api/interactions/:userId` | Reset a user's interaction history (existing feature) |
| POST | `/api/recommendations` | Day 10 recommendation endpoint using the hybrid engine |
| GET | `/api/recommendations/:user_id` | Existing personalized recommendations |
| GET | `/api/recommendations/popular` | Existing popular/cold-start recommendations |
| GET | `/api/recommendations/similar/:product_id` | Existing cosine-similarity recommendations |
| GET | `/api/feed/:user_id` | Existing personalized feed |
| GET | `/api/products` | Existing searchable/filterable catalog (now backed by SQLite items) |
| GET | `/api/products/:product_id` | Existing single product detail |
| GET | `/api/users` | Existing personas with interaction counts |
| GET | `/api/analytics` | Existing evaluation dashboard data |
| POST | `/api/assistant` | Existing AI shopping assistant |
| POST | `/api/db/users` | Existing Day 9 create user |
| GET | `/api/db/interactions` | Existing Day 9 raw SQLite interaction rows |
| GET | `/docs` | Interactive HTML API reference |

No duplicate handlers were introduced: Day 9 `/api/db/items` routes and Day 10 `/api/items` routes share the same handler functions.

## 4. Request and Response Examples

### 4.1 GET `/api/health`

```bash
curl http://localhost:3000/api/health
```

```json
{
  "status": "ok",
  "service": "AI Recommendation Engine",
  "api": "Day 10 REST API",
  "database": {
    "connected": true,
    "users": 5,
    "items": 12,
    "interactions": 14,
    "path": "./data/recommendations.db"
  },
  "cache": { "hits": 0, "misses": 0, "hitRate": 0, "size": 0 },
  "timestamp": "2026-11-28T18:04:56.382Z"
}
```

If the database cannot be reached, the endpoint returns HTTP 500 with `"status": "error"`, `"database": { "connected": false }`, and an error message.

### 4.2 GET `/api/items`

```bash
curl http://localhost:3000/api/items
```

```json
{
  "total": 12,
  "items": [
    {
      "id": 1,
      "name": "Studio Wireless Headphones",
      "category": "Audio",
      "description": "Closed-back planar magnetic wireless headphones ...",
      "legacy_id": "prod-audio-01",
      "price": 27999,
      "rating": 4.9,
      "image": "/src/assets/images/prod_studio_headphones_1795793525333.jpg",
      "stock_status": "In Stock",
      "created_at": "2026-11-28 17:16:19"
    }
  ]
}
```

### 4.3 POST `/api/items`

```bash
curl -X POST http://localhost:3000/api/items \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Wireless Headphones\",\"category\":\"Electronics\",\"description\":\"Bluetooth wireless headphones\"}"
```

```json
{
  "item": {
    "id": 62,
    "name": "Wireless Headphones",
    "category": "Electronics",
    "description": "Bluetooth wireless headphones",
    "legacy_id": null,
    "price": null,
    "rating": null,
    "image": null,
    "stock_status": null,
    "created_at": "2026-11-28 18:05:10"
  }
}
```

Optional fields: `price` (0–1,000,000), `rating` (0–5), `image`, `stockStatus`.

### 4.4 PUT `/api/items/:id`

```bash
curl -X PUT http://localhost:3000/api/items/62 \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Wireless Headphones Pro\",\"category\":\"Audio\",\"price\":2499,\"rating\":4.5}"
```

```json
{
  "item": {
    "id": 62,
    "name": "Wireless Headphones Pro",
    "category": "Audio",
    "description": "Bluetooth wireless headphones",
    "price": 2499,
    "rating": 4.5,
    "stock_status": null,
    "created_at": "2026-11-28 18:05:10"
  }
}
```

### 4.5 DELETE `/api/items/:id`

```bash
curl -X DELETE http://localhost:3000/api/items/62
```

```json
{ "status": "deleted", "id": 62 }
```

A second delete returns `404` with `{"error":"Item 62 not found."}`.

### 4.6 POST `/api/interactions`

```bash
curl -X POST http://localhost:3000/api/interactions \
  -H "Content-Type: application/json" \
  -d "{\"user_id\":\"alex_chen\",\"product_id\":\"prod-audio-01\",\"interaction_type\":\"like\",\"source\":\"catalog\"}"
```

```json
{
  "status": "recorded",
  "interaction": {
    "id": "16",
    "userId": "alex_chen",
    "productId": "prod-audio-01",
    "interactionType": "like",
    "source": "catalog",
    "timestamp": "2026-11-28T18:05:19.851Z"
  }
}
```

Rating example:

```json
{ "user_id": "alex_chen", "product_id": "prod-audio-01", "interaction_type": "rating", "rating": 5 }
```

Accepted aliases: `userId`, `product_id`/`productId`/`item_id`/`itemId`, `interaction_type`/`interactionType`/`type`. Numeric SQLite item IDs are accepted too (e.g. `"product_id": "62"`). `source` defaults to `catalog`.

### 4.7 GET `/api/interactions/:userId`

```bash
curl http://localhost:3000/api/interactions/alex_chen
```

```json
{
  "userId": "alex_chen",
  "total": 5,
  "interactions": [
    {
      "id": "1",
      "userId": "alex_chen",
      "productId": "prod-audio-01",
      "interactionType": "purchase",
      "source": "catalog",
      "timestamp": "2026-11-20T09:15:00.000Z"
    }
  ]
}
```

### 4.8 POST `/api/recommendations`

```bash
curl -X POST http://localhost:3000/api/recommendations \
  -H "Content-Type: application/json" \
  -d "{\"user_id\":\"alex_chen\",\"k\":3}"
```

```json
{
  "userId": "alex_chen",
  "isNewUser": false,
  "algorithm": "Hybrid AI Engine (TF-IDF + Semantic Vector + Collaborative + Popularity)",
  "formulaDescription": "Score = 0.35 × Content TF-IDF + 0.30 × Semantic Cosine + 0.25 × Collaborative + 0.10 × Popularity",
  "recommendations": [
    {
      "product": { "id": "prod-carry-01", "name": "Weatherproof Tech Backpack", "category": "Carry & Travel" },
      "score": 0.6226,
      "explanation": "Popular among users with similar taste and browsing patterns.",
      "strategy": "hybrid",
      "breakdown": {
        "contentScore": 0.4425,
        "semanticScore": 0.8758,
        "collaborativeScore": 0.4557,
        "popularityScore": 0.9108,
        "finalScore": 0.6226
      }
    }
  ],
  "cacheHit": false
}
```

The endpoint uses the same `HybridRecommender` as the existing GET routes and the same cache key (`recs:<userId>:k=<k>`). Newly created SQLite items are converted into catalog products (category-based semantic vector) and can be recommended immediately. A user with no history gets the existing popularity/cold-start fallback (`isNewUser: true`).

## 5. Database Integration

- One SQLite database: `data/recommendations.db`; path configurable with `DATABASE_PATH` or `DATABASE_URL`.
- `server/storage.ts` calls `initializeDatabase()` on startup, which executes `backend/schema.sql` with `CREATE TABLE IF NOT EXISTS`, so tables are created automatically and existing records are preserved.
- Seed logic uses `ON CONFLICT ... DO NOTHING`: deleting or editing an existing item is not overwritten on restart.
- Foreign keys are enabled (`PRAGMA foreign_keys = ON`). Deleting an item cascades to its interactions; deleting a user cascades to their interactions.
- All SQL uses prepared statements with `?` placeholders (parameterized queries).
- Errors from DB helpers are caught in route handlers and converted into JSON error responses.
- `GET /api/health` reports real DB counts via `getDbStats()`.
- The frontend catalog endpoint `/api/products` now derives its products from SQLite rows, merged with the existing rich catalog fields (images, vectors, specs) for seeded products.

## 6. Error Handling

| Situation | Status | Example response |
|---|---|---|
| Missing required field (`name`, `category`, `user_id`, `product_id`) | 400 | `{"error":"name is required and must be a non-empty string."}` |
| Invalid JSON body | 400 | `{"error":"Invalid JSON request body."}` |
| Body too large (> 1 MB) | 413 | `{"error":"Request body is too large."}` |
| Invalid numeric item ID | 400 | `{"error":"A valid numeric item id is required."}` |
| Item not found | 404 | `{"error":"Item 999999 not found."}` |
| Product does not exist for interaction | 404 | `{"error":"Product 'nope' not found."}` |
| Invalid interaction type / rating / `k` | 400 | `{"error":"k must be a number between 1 and 12."}` |
| Duplicate user email (Day 9 endpoint) | 409 | `{"error":"A user with this email already exists."}` |
| Database or internal failure | 500 | `{"error":"Failed to retrieve items."}` or `{"error":"Internal server error."}` |

Validation happens before any SQL write, so invalid requests do not modify the database.

## 7. Testing Instructions

### Start the server

```bash
npm install
npm run dev
```

Open `http://localhost:3000` (frontend), `http://localhost:3000/docs` (API docs), and `http://localhost:3000/api/health`.

### Verified test run (Windows, Node v24.15.0, 28 Nov 2026)

| Test | Result |
|---|---|
| Backend start (`npm run dev`) | Passed — listening on `http://0.0.0.0:3000` |
| `GET /api/health` and `GET /health` | HTTP 200, `connected: true` |
| `GET /api/items` | HTTP 200, 12 existing items |
| `POST /api/items` (Wireless Headphones) | HTTP 201, id 62 created |
| `PUT /api/items/62` (name/category/price/rating) | HTTP 200, updated row returned |
| `POST /api/interactions` (`rating`, value 5) | HTTP 201, interaction id 15 recorded |
| `GET /api/interactions/alex_chen` | HTTP 200, includes the new rating interaction |
| `POST /api/recommendations` (`k=3`) | HTTP 200, new DB item appeared at rank 2 |
| `DELETE /api/items/62` | HTTP 200; cascade removed its interaction (user total 6 → 5) |
| Second `DELETE /api/items/62` | HTTP 404 as expected |
| Invalid/missing field, invalid JSON, invalid ID, bad type, bad `k` | HTTP 400 as expected |
| Existing routes: `/api/products`, GET recs, `/api/feed`, `/api/analytics`, `/api/assistant`, `/docs`, `/` | HTTP 200 |
| `npm run lint` and `npm run build` | Passed |

### curl test sequence

```bash
curl http://localhost:3000/api/health
curl http://localhost:3000/api/items

curl -X POST http://localhost:3000/api/items -H "Content-Type: application/json" \
  -d "{\"name\":\"Wireless Headphones\",\"category\":\"Electronics\",\"description\":\"Bluetooth wireless headphones\"}"

# Replace 62 with the id returned above
curl -X PUT http://localhost:3000/api/items/62 -H "Content-Type: application/json" \
  -d "{\"name\":\"Wireless Headphones Pro\",\"category\":\"Audio\"}"

curl -X POST http://localhost:3000/api/interactions -H "Content-Type: application/json" \
  -d "{\"user_id\":\"alex_chen\",\"product_id\":\"prod-audio-01\",\"interaction_type\":\"like\"}"

curl http://localhost:3000/api/interactions/alex_chen

curl -X POST http://localhost:3000/api/recommendations -H "Content-Type: application/json" \
  -d "{\"user_id\":\"alex_chen\",\"k\":3}"

curl -X DELETE http://localhost:3000/api/items/62
```

The same requests can be run in Thunder Client: create a request, set the method/URL, add a `Content-Type: application/json` header, paste the JSON body, and send.

## 8. Challenges and Solutions

1. **Existing project already had Day 9 DB routes.**  
   Added canonical Day 10 `/api/items` routes that share handler functions with `/api/db/items`, so no logic is duplicated and old integrations keep working.

2. **Frontend used string IDs (`prod-audio-01`, `alex_chen`) while SQLite uses integer keys.**  
   Kept `legacy_id` mapping and extended interaction handling to accept both legacy IDs and numeric DB IDs.

3. **Needed new API-created items to affect recommendations.**  
   `getAllProducts()` now builds catalog products from SQLite rows, filling missing fields from category profiles so the existing hybrid recommender can score new items immediately.

4. **Seeding could overwrite user edits on restart.**  
   Changed seed inserts to `ON CONFLICT DO NOTHING`, preserving existing DB records.

5. **Invalid JSON previously produced a non-JSON Express error.**  
   Added a central error middleware returning consistent JSON with 400/413/500 status codes.

6. **Single server ports and secrets.**  
   The Express server serves both API and frontend; `GEMINI_API_KEY` remains server-side via `.env`, and `.env`/database files are not committed.
