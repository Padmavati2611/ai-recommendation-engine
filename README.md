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

1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
 3. Run the app:
    `npm run dev`

## Phase 8 – Wishlist / Favorites System

### Feature Explanation

The wishlist is fully integrated into the existing storefront. A heart action appears on every product card (catalog, personalized recommendations, and popular items) and inside the product detail modal. Clicking it saves the product, fills the heart, and updates the live count in the navbar (`Wishlist ♡ n`). Clicking the same heart again removes the product, prevents duplicates, and decrements the count. A dedicated `My Wishlist` section shows saved product images, names, categories, descriptions, prices, `View Product`, and remove actions. When empty, it displays an illustrated empty state with an `Explore Products` button that returns to the catalog.

Saved products are persisted in `localStorage` under `ai-recommendation-wishlist`. The stored value is validated on startup, malformed entries are ignored, and duplicates are filtered out. Adding a product also records the existing `like` interaction so the recommendation engine continues to personalize from wishlist activity. Cart, recommendations, feed, analytics, and product detail flows remain unchanged.

### Files Modified

- `src/App.tsx` — wishlist state, persistence, toggle/remove handlers, navigation wiring, card/modal/page props.
- `src/components/Navbar.tsx` — wishlist navigation button with live count.
- `src/components/ProductCard.tsx` — wishlist heart toggle and filled state.
- `src/components/ProductDetailModal.tsx` — save/remove wishlist action in product details.
- `src/components/Wishlist.tsx` — wishlist page, responsive cards, remove buttons, empty state.
- `README.md` — Phase 8 documentation.

### Verification / Testing Results

Automated checks executed successfully:

- `npm run lint` (`tsc --noEmit`) — passed with no errors.
- `npm run build` (`vite build`) — passed; only the existing Vite `__dirname` config warning remains.
- `npm run start` — server started on port 3000.
- `GET /health` — returned `status: ok`.
- `GET /api/products` — returned 12 products.
- `GET /api/recommendations/alex_chen?k=6` — returned 6 personalized recommendations.
- `GET /api/analytics?k=4` — returned catalog and interaction metrics.

Manual browser checklist (UI interactions):

1. Open a product card and click the heart — product is saved and the heart becomes filled.
2. Confirm the navbar shows `Wishlist ♡ 1`.
3. Open the `My Wishlist` section — the product appears with image, category, description, price, `View Product`, and remove action.
4. Refresh the page — the product and count remain saved.
5. Click the filled heart again or use `Remove` — the product disappears and the count decreases.
6. Remove all saved products — the `Your Wishlist is Empty` state and `Explore Products` button appear.
7. Verify recommendations, feed, product details, cart, checkout, and analytics still work as before.

### Screenshots

Capture the following views with `npm run dev` and add them to your repository when preparing the final submission:

1. Product card with an unfilled heart.
2. Product card with a filled heart and navbar count.
3. `My Wishlist` section with saved products.
4. Empty wishlist state with the `Explore Products` button.

### Challenges Faced and Solutions

- **Duplicate `useState` declaration:** an incomplete wishlist implementation declared `wishlist` twice, causing four TypeScript errors. It was replaced with a single validated initializer.
- **Heart behavior conflict:** the existing heart recorded AI `like` interactions but did not remove items. The heart now toggles wishlist membership and still records the `like` interaction when saving.
- **Stale/corrupted localStorage:** saved data is parsed safely, non-product entries are ignored, and duplicate IDs are filtered on load.
- **Mobile navigation:** the wishlist control was added to the always-visible navbar actions so it remains accessible when the desktop nav links are hidden.

## Phase 9 – AI Shopping Assistant

### Feature Explanation

A floating chat assistant is available from every page in the bottom-right corner. It opens an expandable chat window with the welcome message, session-scoped history (saved in `sessionStorage`), user and assistant bubbles, a typing indicator, clear-chat control, suggested prompts, and responsive mobile/desktop layouts. Replies include real catalog products with image, name, price, category, rating, and **View Product**, **Add to Cart**, and wishlist actions wired into the existing handlers.

Natural-language requests are parsed server-side for budget, category, rating, student intent, comparisons, and personalization. Recommendations reuse `HybridRecommender` (personalized hybrid scoring or popularity cold-start fallback) and are filtered against the actual product catalog. The catalog has no laptops or skincare items, so the assistant says so explicitly and offers only real, closest alternatives instead of inventing products.

### AI Integration

`POST /api/assistant` accepts `{ message, userId, history }`. When `GEMINI_API_KEY` is configured, the server calls Gemini with the catalog inventory and the shopper's recent activity, validates every returned product ID against the catalog and parsed filters, and falls back to the catalog engine for unusable or failed responses. The key is read only in server code and is never sent to the browser; `.env.local` and `.env` are loaded server-side with `dotenv`. With no key configured, the assistant works entirely through the existing recommendation engine.

### Files Modified / Added

- `server/assistant.ts` — new conversation service: intent parsing, catalog ranking, Gemini integration, and fallback replies.
- `server.ts` — `POST /api/assistant` endpoint, request validation, server-side dotenv loading, and API docs entry.
- `server/types.ts`, `src/types.ts` — shared assistant request/response types.
- `src/components/ShoppingAssistant.tsx` — new chat interface and product action cards.
- `src/App.tsx` — assistant mounted for the active shopper profile and connected to product detail, cart, and wishlist actions.
- `.env.example` — optional `GEMINI_API_KEY` and `ASSISTANT_MODEL` settings.

### Verification

- `npm run lint` (`tsc --noEmit`) and `npm run build` — passed.
- `POST /api/assistant` verified for all example requests (laptop under ₹50,000, students, good ratings, skincare, comparisons, personalized interests), plus greeting and invalid-input handling.
- Verified graceful fallback with an invalid AI key: response stays in catalog mode with an explanatory notice and no key exposure.

