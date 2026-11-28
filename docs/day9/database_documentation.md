# Day 9 - Database Design and Integration

## 1. Database Selection and Reason
- **Database used:** SQLite
- **Why SQLite:** It is lightweight, file-based, easy to set up for beginners, and requires no separate database server. It fits this project because the app already runs locally with Node.js/Express and stores app data in the `data/` folder. SQLite also supports SQL, primary/foreign keys, and ACID transactions, which makes it a good choice for learning real database integration.

## 2. Database Files
- `backend/schema.sql` - SQL schema (tables, keys, indexes)
- `backend/database.js` - SQLite connection, initialization, and CRUD helper functions
- `server/storage.ts` - integrates SQLite into the existing Node/Express app (replaces JSON-file persistence for interactions/metrics while keeping existing product catalog and recommender logic working)
- `data/recommendations.db` - SQLite database file (created automatically at runtime)

## 3. Tables, Fields, and Data Types

### `users`
| Field | Type | Constraints | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Unique user ID |
| `name` | TEXT | NOT NULL | User display name |
| `email` | TEXT | NOT NULL, UNIQUE | User email |
| `legacy_id` | TEXT | UNIQUE | Maps existing app persona IDs (e.g., `alex_chen`) to DB users |
| `created_at` | DATETIME | NOT NULL, DEFAULT CURRENT_TIMESTAMP | Creation timestamp |

### `items`
| Field | Type | Constraints | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Unique item ID |
| `name` | TEXT | NOT NULL | Item name |
| `category` | TEXT | NOT NULL | Item category |
| `description` | TEXT | NOT NULL, DEFAULT '' | Item description |
| `legacy_id` | TEXT | UNIQUE | Maps existing catalog product IDs to DB items |
| `price` | REAL | NULL allowed | Item price (optional extension for app integration) |
| `rating` | REAL | NULL allowed | Item rating (optional extension) |
| `image` | TEXT | NULL allowed | Image path (optional extension) |
| `stock_status` | TEXT | NULL allowed | Stock status (optional extension) |
| `created_at` | DATETIME | NOT NULL, DEFAULT CURRENT_TIMESTAMP | Creation timestamp |

### `interactions`
| Field | Type | Constraints | Description |
|---|---|---|---|
| `id` | INTEGER | PRIMARY KEY AUTOINCREMENT | Unique interaction ID |
| `user_id` | INTEGER | NOT NULL, FOREIGN KEY -> `users(id)` | User who performed interaction |
| `item_id` | INTEGER | NOT NULL, FOREIGN KEY -> `items(id)` | Item involved in interaction |
| `interaction_type` | TEXT | NOT NULL | `view`, `click`, `like`, `add_to_cart`, `purchase`, etc. |
| `rating` | REAL | NULL allowed | Optional rating value |
| `source` | TEXT | DEFAULT 'catalog' | Source surface (`catalog`, `recommended`, etc.) |
| `created_at` | DATETIME | NOT NULL, DEFAULT CURRENT_TIMESTAMP | Interaction timestamp |

### `app_metrics` (support table)
| Field | Type | Constraints | Description |
|---|---|---|---|
| `key` | TEXT | PRIMARY KEY | Metric name |
| `value` | INTEGER | NOT NULL, DEFAULT 0 | Metric value |
| `updated_at` | DATETIME | NOT NULL, DEFAULT CURRENT_TIMESTAMP | Last update |

## 4. Primary Keys and Foreign Keys
- **Primary keys:** `users.id`, `items.id`, `interactions.id`, `app_metrics.key`
- **Foreign keys:**
  - `interactions.user_id` references `users(id)` with `ON DELETE CASCADE`
  - `interactions.item_id` references `items(id)` with `ON DELETE CASCADE`
- `PRAGMA foreign_keys = ON;` is enabled in `schema.sql` and in `backend/database.js`.

## 5. Relationships Between Tables
- **One-to-Many:** One `user` can have many `interactions`.
- **One-to-Many:** One `item` can have many `interactions`.
- **Many-to-Many (logical):** Users and items are related through the `interactions` table (a user can interact with many items; an item can be interacted with by many users).

## 6. Database Connection
- `backend/database.js` uses Node's built-in `node:sqlite` (`DatabaseSync`) to connect to SQLite.
- Database path is configurable via environment variables:
  - `DATABASE_PATH` (preferred, e.g. `./data/recommendations.db`)
  - `DATABASE_URL` (`sqlite:///...` format, supported)
- On startup, the server calls `initializeStorage()` which:
  1. Opens/creates the SQLite DB file
  2. Executes `backend/schema.sql`
  3. Seeds users/items from existing app data
  4. Seeds/migrates interactions and metrics
- The API `/health` endpoint reports database connectivity and DB stats.

## 7. CRUD Operations Implemented

### Database module CRUD (`backend/database.js`)
- **Create**
  - `createUser(...)`
  - `createItem(...)`
  - `createInteraction(...)`
- **Read**
  - `getAllUsers()`, `getUserById()`, `getUserByEmail()`
  - `getAllItems()`, `getItemById()`
  - `getAllInteractions()`, `getInteractionsByUserId()`
- **Update**
  - `updateItem(id, updates)`
- **Delete**
  - `deleteItem(id)` (safe: returns false if not found; FK cascade removes related interactions)
  - `deleteInteractionsByUserId(userId)` (used by reset history feature)

### API endpoints exposed in `server.ts` (Day 9)
- `POST /api/db/users` - create user
- `GET /api/db/items` - read items
- `POST /api/db/items` - create item
- `PUT /api/db/items/:id` - update item
- `DELETE /api/db/items/:id` - delete item
- `GET /api/db/interactions` - read interactions

### Existing app integration
- `POST /api/interactions` now stores interactions in SQLite (through `server/storage.ts`)
- `GET /api/interactions/:user_id` reads interactions from SQLite
- Recommendation endpoints (`/api/recommendations/*`, `/api/feed/*`) use interactions from SQLite
- Analytics uses SQLite-backed interaction/request metrics

## 8. Integration with Recommendation System
- The hybrid recommender logic (`server/recommender.ts`) was preserved.
- `server/storage.ts` was refactored to use SQLite for:
  - user interaction persistence
  - recommendation request/impression metrics
  - legacy `data/store.json` migration (one-time)
- Existing catalog products remain in `server/data.ts` for frontend compatibility (images, semantic vectors, etc.), and are synchronized into SQLite `items` table on startup. This keeps the existing UI and recommender working while satisfying Day 9 database integration.

## 9. Security and Error Handling
- **Parameterized SQL queries** are used throughout (`prepare(...).run/get/all` with placeholders) to prevent SQL injection.
- **Environment variables** used for DB config (`DATABASE_PATH`, `DATABASE_URL`), no secrets hardcoded.
- **Input validation** on Day 9 CRUD API routes (required fields, numeric ID checks).
- **Error handling** with `try/catch` in DB initialization and API routes; `/health` returns DB error status.
- **Safe delete**: `DELETE /api/db/items/:id` returns 404 if item missing; FK cascade handles related interactions.

## 10. Challenges Encountered and Solutions
1. **Existing app already had persistence (`data/store.json`) and complex recommender types**
   - **Solution:** Integrated SQLite at the storage layer (`server/storage.ts`) instead of rewriting recommender/frontend. This preserved existing features and satisfied database integration.
2. **Existing frontend uses string persona/product IDs, while Day 9 schema requires integer PK/FK IDs**
   - **Solution:** Added `legacy_id` mapping columns in `users` and `items` tables and mapped legacy IDs to integer DB IDs internally.
3. **Need to support both existing app behavior and Day 9 CRUD requirements**
   - **Solution:** Added dedicated `/api/db/*` CRUD endpoints for Day 9 while keeping existing endpoints functional.
4. **SQLite package choice in Node environment**
   - **Solution:** Used Node's built-in `node:sqlite` (`DatabaseSync`) to avoid extra native dependency installation issues.

## 11. Verification Summary (to be filled after tests)
- Database connection: pending test run
- Schema creation: pending test run
- CRUD operations: pending test run
- Existing features: pending test run
