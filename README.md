# AI Recommendation Engine

An AI-powered recommendation system designed to suggest relevant items based on user preferences and available data.

## About the Project

The AI Recommendation Engine is a web-based project that demonstrates how recommendation systems can help users discover items that match their interests.

The project combines a user interface and backend components to process recommendation-related data and present results to users.

## Project Objectives

- Build an AI-based recommendation application.
- Provide relevant suggestions based on available data.
- Create a simple and user-friendly interface.
- Understand how frontend and backend components work together.

## Technologies Used

- Frontend: React, TypeScript, Vite, Tailwind CSS
- Backend: Node.js, Express, TypeScript (`tsx`)
- AI / Recommendation Logic: Hybrid recommender (TF-IDF/content + semantic vectors + collaborative + popularity)
- Data Storage: SQLite (Day 9 integration) + legacy `data/store.json` migration support

## Project Structure

```text
ai-recommendation-engine/
├── backend/
│   ├── app/                     # Legacy FastAPI scaffold (optional)
│   ├── database.js              # SQLite connection + CRUD helpers (Day 9)
│   ├── schema.sql               # SQLite schema (Day 9)
│   └── .env.example
├── data/
│   ├── recommendations.db       # SQLite DB file (auto-created at runtime)
│   └── store.json               # Legacy store (migrated into SQLite on startup)
├── docs/
│   ├── day9/
│   │   ├── database_documentation.md
│   │   └── database_schema.png
│   └── day10/
│       └── api_documentation.md          # Day 10 API docs
├── server/
│   ├── analytics.ts
│   ├── assistant.ts
│   ├── recommender.ts
│   ├── storage.ts               # SQLite-integrated storage layer
│   └── types.ts
├── src/
│   ├── api/client.ts            # Single frontend API client (Day 11)
│   └── ...                      # React components / pages
├── .env.example
├── server.ts                    # Express API + Vite dev server
├── package.json
└── README.md
```

## Installation and Setup

### 1. Clone the repository

```bash
git clone https://github.com/Padmavati2611/ai-recommendation-engine.git
```

### 2. Navigate to the project

```bash
cd ai-recommendation-engine
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Copy `.env.example` to `.env` (or `.env.local`) and adjust if needed:

```bash
# Windows PowerShell
Copy-Item .env.example .env

# macOS/Linux
cp .env.example .env
```

Important variables:
- `DATABASE_PATH=./data/recommendations.db` — SQLite file (Day 9)
- `VITE_API_BASE_URL=` — optional frontend API base URL (Day 11)

Leave `VITE_API_BASE_URL` empty for the default combined setup: Express serves the built frontend and REST API on the same origin (`http://localhost:3000`). Set it to `http://localhost:3000` only when the frontend is served from a different port/origin.

### 5. Run the application

```bash
npm run dev
```

Open the local URL displayed in your terminal (usually `http://localhost:3000`).

## How It Works

1. The application receives or loads recommendation-related data.
2. The recommendation logic processes the available information.
3. User interactions are stored in SQLite and used by the recommendation engine.
4. Relevant items are selected based on the implemented recommendation approach.
5. The results are displayed through the application interface.

## Day 9 - Database Design and Integration

### Database Selection
- **SQLite** was selected because it is lightweight, file-based, beginner-friendly, and easy to integrate into a Node.js project without running a separate database server.

### Database Files (Day 9)
- `backend/schema.sql` - table creation SQL
- `backend/database.js` - SQLite connection, initialization, parameterized CRUD helpers
- `server/storage.ts` - integrates SQLite with existing app/recommender
- `docs/day9/database_documentation.md` - detailed documentation
- `docs/day9/database_schema.png` - schema diagram

### Tables Implemented
- `users` (`id`, `name`, `email`, `created_at`, plus `legacy_id` for app integration)
- `items` (`id`, `name`, `category`, `description`, `created_at`, plus app integration fields)
- `interactions` (`id`, `user_id`, `item_id`, `interaction_type`, `rating`, `created_at`, plus `source`)

### Relationships
- One user -> many interactions
- One item -> many interactions
- Users and items are linked through interactions

### Database Connection
- SQLite connection is created in `backend/database.js` using Node's built-in `node:sqlite`.
- Schema is auto-created on app startup (`initializeStorage()` in `server/storage.ts`).
- DB path is configured via `.env` (`DATABASE_PATH` / `DATABASE_URL`).

### CRUD Operations (Day 9 API)
- **Create user:** `POST /api/db/users`
- **Create item:** `POST /api/db/items`
- **Read items:** `GET /api/db/items`
- **Read interactions:** `GET /api/db/interactions`
- **Update item:** `PUT /api/db/items/:id`
- **Delete item:** `DELETE /api/db/items/:id`

Existing app endpoints also use SQLite now:
- `POST /api/interactions` (create interaction)
- `GET /api/interactions/:user_id` (read user interactions)
- `DELETE /api/interactions/:user_id` (reset user interactions)
- `/api/recommendations/*` and `/api/feed/*` read interaction history from SQLite

### How to Verify Database Connectivity
1. Start the app: `npm run dev`
2. Open: `http://localhost:3000/health`
3. Confirm response includes `"database": { "connected": true, ... }`

### How to Test CRUD (Example Commands)

Use a second terminal while `npm run dev` is running.

#### Create (User)
```bash
curl -X POST http://localhost:3000/api/db/users \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Test User\",\"email\":\"test.user@example.com\"}"
```

#### Create (Item)
```bash
curl -X POST http://localhost:3000/api/db/items \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Desk Pad\",\"category\":\"Workspace\",\"description\":\"Large desk pad\",\"price\":1499,\"rating\":4.5}"
```

#### Read (Items)
```bash
curl http://localhost:3000/api/db/items
```

#### Read (Interactions)
```bash
curl http://localhost:3000/api/db/interactions
```

#### Update (Item)
```bash
curl -X PUT http://localhost:3000/api/db/items/1 \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Desk Pad Pro\",\"price\":1699}"
```

#### Delete (Item)
```bash
curl -X DELETE http://localhost:3000/api/db/items/1
```

### Challenges and Solutions (Day 9)
- **Challenge:** Existing app used JSON file storage and string IDs for personas/products.  
  **Solution:** Added SQLite storage layer and `legacy_id` mapping columns to integrate DB without breaking frontend/recommender.
- **Challenge:** Needed to preserve existing features while adding required CRUD.  
  **Solution:** Kept existing endpoints and added new `/api/db/*` CRUD endpoints for Day 9 requirements.
- **Challenge:** Avoid extra native dependencies.  
  **Solution:** Used Node built-in `node:sqlite` with parameterized queries.

## Day 10 — Backend Development and API Integration

Day 10 exposes the existing SQLite database and recommendation engine through a documented REST API used by the React frontend. All Day 9 routes and UI features remain available.

### New / canonical endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Check backend + SQLite connection (alias: `/health`) |
| GET | `/api/items` | List SQLite items (alias: `/api/db/items`) |
| POST | `/api/items` | Create an item |
| PUT | `/api/items/:id` | Update an item |
| DELETE | `/api/items/:id` | Delete an item safely |
| POST | `/api/interactions` | Save view / click / like / rating / add_to_cart / purchase |
| GET | `/api/interactions/:userId` | Read a user's interaction history |
| POST | `/api/recommendations` | Hybrid recommendations from the existing engine |

Full request/response examples, error codes, testing steps, and challenges are in [`docs/day10/api_documentation.md`](docs/day10/api_documentation.md).

### What changed

- `server.ts` now hosts the canonical Day 10 routes, shared handlers for the old `/api/db/items` aliases, POST recommendations, and consistent JSON error handling (400/404/413/500).
- `server/storage.ts` derives the product catalog from SQLite rows, accepts numeric or legacy IDs, stores optional `rating` values, and preserves existing DB records with `ON CONFLICT DO NOTHING` seeding.
- `src/App.tsx` requests recommendations through `POST /api/recommendations`, shows recommendation errors, and displays live API + SQLite status in the footer.
- The existing `/api/products`, feed, analytics, assistant, wishlist, and dashboard features are unchanged in behavior and styling.

### Quick Day 10 test

```bash
npm run dev
curl http://localhost:3000/api/health
curl http://localhost:3000/api/items
curl -X POST http://localhost:3000/api/items -H "Content-Type: application/json" \
  -d "{\"name\":\"Wireless Headphones\",\"category\":\"Electronics\",\"description\":\"Bluetooth wireless headphones\"}"
curl -X POST http://localhost:3000/api/recommendations -H "Content-Type: application/json" \
  -d "{\"user_id\":\"alex_chen\",\"k\":3}"
```

## Day 11 — End-to-End Integration and Preference Workflow

Day 11 connects the existing React storefront, Express API, and SQLite database into one working application without redesigning or replacing the existing UI. `npm run dev` starts the Vite middleware, REST API, and seeded database together; open `http://localhost:3000`.

### Centralized API client

All frontend network calls go through [`src/api/client.ts`](src/api/client.ts). The base URL is read from `VITE_API_BASE_URL`, with a same-origin fallback for the combined Express setup. Components no longer hardcode `/api/...` URLs. `ApiError` turns HTTP errors and backend-unavailable failures into consistent UI error messages.

### End-to-end API workflow

1. **Bootstrap the storefront**
   - `GET /api/users` loads selectable personas.
   - `GET /api/products?category=...&search=...` loads the catalogue/category filter.
   - `POST /api/recommendations` loads personalized items.
   - `GET /api/feed/:userId` loads popular, recently viewed, and similar-discovery sections.
   - `GET /api/health` and `GET /api/analytics?k=4` power the footer status and dashboard.
2. **Set preferences and get recommendations**
   - The recommendation form submits `categories`, `interests`, `maxPrice`, `minRating`, and `excludeInteracted`.
   - Backend validates input, filters the candidate pool, reranks by interest overlap, and returns `appliedFilters` plus `matchedPreferences`.
   - Duplicate submissions are disabled, retry is available, loading shows skeleton cards, and an empty result shows `No recommendations found. Try changing your preferences.`
3. **Explore a product**
   - Clicking a product opens the existing detail modal.
   - `GET /api/recommendations/similar/:productId?k=3` loads similar items.
4. **Personalize from interactions**
   - Views, likes, add-to-cart, purchases, and ratings call `POST /api/interactions`.
   - History is read with `GET /api/interactions/:userId` and reset with `DELETE /api/interactions/:userId`.
   - Recommendations and feed refresh after interactions so SQLite changes are reflected immediately.
5. **Ask the assistant**
   - `POST /api/assistant` sends the current message, user, and recent chat history through the same API client.

Every endpoint above already exists in `server.ts`; Day 11 wires them together rather than inventing new routes.

### Preference request example

```bash
curl -X POST http://localhost:3000/api/recommendations \
  -H "Content-Type: application/json" \
  -d "{\"user_id\":\"alex_chen\",\"k\":6,\"categories\":[\"Audio\"],\"interests\":[\"wireless\"],\"maxPrice\":20000,\"minRating\":4.5,\"excludeInteracted\":true}"
```

Invalid input (wrong types, too many/too-short interests, out-of-range numbers) returns HTTP 400 with a JSON `error` message.

### Day 11 verification

```bash
npm run lint
npm run build
npm run dev
```

In a second terminal:

```bash
curl http://localhost:3000/api/health
curl -X POST http://localhost:3000/api/recommendations -H "Content-Type: application/json" \
  -d "{\"user_id\":\"alex_chen\",\"k\":3,\"categories\":[\"Audio\"]}"
curl -X OPTIONS http://localhost:3000/api/recommendations \
  -H "Origin: http://localhost:5173" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type" -i
```

The CORS preflight should return `204` with `Access-Control-Allow-Origin: *`, the expected methods, and `Content-Type, Authorization` in `Access-Control-Allow-Headers`.

## Phase 8 – Wishlist / Favorites System

The wishlist is fully integrated into the existing storefront. A heart action appears on every product card and inside the product detail modal. Clicking it saves/removes products, updates the navbar count, and persists in `localStorage` (`ai-recommendation-wishlist`). Saving a product also records a `like` interaction for personalization.

## Phase 9 – AI Shopping Assistant

A floating chat assistant is available in the storefront. It supports session chat history, suggested prompts, and product recommendations via `/api/assistant`, with Gemini integration when configured and catalog-engine fallback otherwise.

## Future Improvements

- Improve recommendation accuracy.
- Expand user preference management (saved profiles, multi-select categories, richer filters).
- Integrate additional datasets.
- Enhance the user interface.
- Deploy the application for public access.

## Author

**Padmavati B**

GitHub: [Padmavati2611](https://github.com/Padmavati2611)

## License

This project is created for learning and development purposes.
