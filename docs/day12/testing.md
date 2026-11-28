# Day 12 Test Cases and Results

Execution date: 2026-11-29  
Application: `http://localhost:3000` (`npm run dev`)  
Database: `data/recommendations.db`

## How the tests were executed

```bash
npm run lint
npm run build
npm run test:baseline
npm run test:smoke
```

`test:baseline` verifies the pre-existing features and four bugs found during Day 12.  
`test:smoke` verifies the new feedback API, analytics, duplicate handling, validation, and explainable ranking adjustment. Both scripts clean up the records they create.

## Summary

| Suite | Executed | PASS | FAIL | NOT RUN |
|---|---:|---:|---:|---:|
| Baseline API sweep | 19 | 19 | 0 | 0 |
| Feedback smoke tests | 10 | 10 | 0 | 0 |
| Static/build checks | 2 | 2 | 0 | 0 |
| Browser visual / responsive checks | 4 | 0 | 0 | 4 |

## Baseline API sweep

| Test Case ID | Module | Scenario | Input | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|---|
| BASE-01 | Homepage | App HTML is served | `GET /` | HTTP 200 and `id="root"` present | HTTP 200, root marker `true` | PASS |
| BASE-02 | Health | Backend and SQLite are connected | `GET /api/health` | HTTP 200, `status=ok`, `database.connected=true` | HTTP 200, `connected=true`, users `7`, items `12`, interactions `9` | PASS |
| BASE-03 | Users | Personas are available | `GET /api/users` | HTTP 200, non-empty array | HTTP 200, count `4` | PASS |
| BASE-04 | Catalogue | Products are available | `GET /api/products` | HTTP 200, `total > 0` | HTTP 200, total `12` | PASS |
| BASE-05 | Search | Search filters products | `GET /api/products?q=wireless` | HTTP 200, array returned | HTTP 200, count `5` | PASS |
| BASE-06 | Category filter | Category filter works | `GET /api/products?category=Audio` | HTTP 200, all items in Audio | HTTP 200, Audio count `3` | PASS |
| BASE-07 | Recommendations | Personalized recommendations load | `POST /api/recommendations` with `user_id=alex_chen, k=6` | HTTP 200, recommendations returned | HTTP 200, count `6`, `cacheHit=true` | PASS |
| BASE-08 | Preference form | Preferences filter recommendations | `POST /api/recommendations` with Audio, wireless, maxPrice `20000`, minRating `4` | HTTP 200, all results in Audio | HTTP 200, count `1`, applied filters matched | PASS |
| BASE-09 | Feed | Personalized feed loads | `GET /api/feed/alex_chen` | HTTP 200, popular array returned | HTTP 200, popular `4`, recently viewed `4` | PASS |
| BASE-10 | DB read | Interaction history is readable | `GET /api/interactions/test_user` | HTTP 200, array returned | HTTP 200, count `0` | PASS |
| BASE-11 | DB write | Interaction is stored | `POST /api/interactions` with test user, `prod-home-01`, `view` | HTTP 201 | HTTP 201, `status=recorded` | PASS |
| BASE-12 | DB delete | Interaction history is reset | `DELETE /api/interactions/day12_baseline_user` | HTTP 200 | HTTP 200, `status=reset` | PASS |
| BASE-13 | Analytics | Analytics metrics are returned | `GET /api/analytics?k=4` | HTTP 200, numeric CTR | HTTP 200, CTR `1.09` | PASS |
| BASE-14 | Similar recommendations | Similar items load | `GET /api/recommendations/similar/prod-audio-01?k=3` | HTTP 200, array returned | HTTP 200, count `3` | PASS |
| BASE-15 | Assistant | Assistant responds | `POST /api/assistant` with wireless-headphones query | HTTP 200, string reply | HTTP 200, mode `catalog`, products `1` | PASS |
| BASE-16 | Input validation bug | Invalid `k` is rejected | `GET /api/recommendations/popular?k=abc` | HTTP 400 with validation error | HTTP 400, `k must be a whole number between 1 and 12.` | PASS |
| BASE-17 | Numeric item id bug | Numeric product ID is accepted | `POST /api/interactions` with `product_id="1"` | HTTP 201 | HTTP 201 for product_id `"1"` | PASS |
| BASE-18 | Numeric user alias bug | Numeric and legacy user IDs match | `GET /api/recommendations/1` and `/alex_chen` | Same `isNewUser` value | Both `isNewUser=false` | PASS |
| BASE-19 | CORS malformed JSON bug | CORS header survives parse errors | `POST /api/interactions` with malformed JSON and `Origin: http://localhost:5173` | HTTP 400 with `Access-Control-Allow-Origin` | HTTP 400, `ACAO=*` | PASS |

## Feedback feature smoke tests

| Test Case ID | Module | Scenario | Input | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|---|
| D12-API-01 | Feedback ranking | A recommendation product can be selected | `GET /api/recommendations/day12_smoke_user?k=6` | A product ID is returned | `prod-carry-01`, existing adjustment `0` | PASS |
| D12-API-02 | Feedback API | Valid feedback is stored | `POST /api/recommendations/feedback` with `helpful=true, rating=5` | HTTP 201, `status=saved` | HTTP 201, `status=saved` | PASS |
| D12-API-03 | Feedback API | Duplicate feedback is rejected | Same user + product submitted again | HTTP 409 duplicate error | HTTP 409, duplicate message returned | PASS |
| D12-API-04 | Feedback API | Out-of-range rating is rejected | `rating=6` | HTTP 400 rating error | HTTP 400, `rating must be a number between 1 and 5.` | PASS |
| D12-API-05 | Feedback API | Missing helpful flag is rejected | Body without `helpful` | HTTP 400 helpful error | HTTP 400, `helpful must be a boolean...` | PASS |
| D12-API-06 | Feedback API | Feedback is readable by user | `GET /api/recommendations/feedback/day12_smoke_user` | `total=1`, matching product ID | `total=1`, `prod-carry-01` | PASS |
| D12-API-07 | Feedback analytics | Stats increase after submission | `GET /api/recommendations/feedback/stats` | Total and helpful increase by `1` | Total `1→2`, helpful `1→2` | PASS |
| D12-API-08 | Feedback ranking | Helpful feedback changes the score | `GET /api/recommendations/day12_smoke_user?k=6` after feedback | Positive `feedbackAdjustment` and explanation | Adjustment `0.05`, explanation appended | PASS |
| D12-API-09 | Feedback API | Feedback can be reset | `DELETE /api/recommendations/feedback/day12_smoke_user` | HTTP 200 and at least one removal | HTTP 200, `removed=1` | PASS |
| D12-API-10 | Feedback analytics | Cleanup restores stats | `GET /api/recommendations/feedback/stats` after reset | Total returns to starting value | Total `2→1` | PASS |

## Static and build checks

| Test Case ID | Module | Scenario | Input | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|---|
| D12-BUILD-01 | Tooling | TypeScript type check | `npm run lint` | No errors | No errors | PASS |
| D12-BUILD-02 | Tooling | Production build | `npm run build` | Build completes | Built in `2.69s`; chunk-size warning only | PASS |

## Browser checks not executed

| Test Case ID | Module | Scenario | Input | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|---|
| D12-UI-01 | UI | Feedback controls render in browser | Click For You and inspect recommendation cards | Helpful / Not Helpful controls visible | Browser automation unavailable | NOT RUN |
| D12-UI-02 | UI | Duplicate submission guard in browser | Submit feedback twice in UI | Second save blocked with saved state | Browser automation unavailable | NOT RUN |
| D12-UI-03 | UI | Feedback dashboard renders | Open Analytics view | New feedback cards and bars visible | Browser automation unavailable | NOT RUN |
| D12-UI-04 | Responsive | Mobile navigation is usable | Resize to `375px` | Horizontal mobile nav visible and scrollable | Browser automation unavailable | NOT RUN |

## Bugs found and fixed

| Bug ID | Scenario | Root cause | Fix | Verified by |
|---|---|---|---|---|
| BUG-01 | Invalid `k=abc` returned HTTP 200 with zero items | Query parameter was not validated for popular/similar/user recommendation routes | Added `parsePositiveLimit` and applied it to all affected routes | BASE-16 |
| BUG-02 | Numeric `product_id="1"` returned HTTP 404 | Product lookup supported only legacy string IDs | Added numeric DB-ID fallback in `getProductById` and shared resolvers | BASE-17 |
| BUG-03 | `/api/recommendations/1` treated an existing user as new | Numeric legacy ID was not mapped to the public user ID | Centralized user resolution in `resolvePublicUserId` | BASE-18 |
| BUG-04 | Malformed JSON errors lacked CORS headers | `express.json()` was mounted before CORS middleware | Moved CORS middleware before body parsing | BASE-19 |
| BUG-05 | Analytics grid could overflow on narrow screens | Fixed five-column layout | Responsive 2/3/5-column layout | D12-BUILD-02 |
| BUG-06 | Checkout showed success even when persistence failed | `onCheckout` always resolved successfully | Handler now returns boolean; confirmation only on success; partial failures keep cart | D12-BUILD-01 |
| BUG-07 | Buy Now showed purchase notice without backend confirmation | `onInteract` result was ignored | `onInteract` now returns boolean and modal checks it | D12-BUILD-01 |
| BUG-08 | Rapid search typing could show stale results | No request sequencing in catalog fetch | Added request ID guard so only latest response updates state | D12-BUILD-01 |
| BUG-09 | Wishlist persistence could throw in restricted storage environments | `localStorage.setItem` was unguarded | Wrapped in `try/catch` with user-facing message | D12-BUILD-01 |
| BUG-10 | Dialogs could not be closed with Escape | No keyboard listener in product/cart dialogs | Added Escape handlers with cleanup | D12-BUILD-01 |
| BUG-11 | Score breakdown toggle lacked state semantics | Missing `aria-expanded` / `aria-controls` | Added ARIA attributes and stable breakdown ID | D12-BUILD-01 |
| BUG-12 | Mobile navigation links were hidden with no replacement | Nav links used `hidden md:flex` only | Added scrollable mobile nav bar | D12-BUILD-02 |

## Notes

- Feedback is one submission per `user_id + product_id`; duplicates return HTTP 409 instead of silently overwriting.
- Feedback ranking adjustment is capped at `±0.05` so preferences and interaction signals still dominate.
- Feedback submission clears the recommendation cache and refreshes the UI so score explanations update immediately.
- The `vite build` chunk-size warning is informational and does not affect correctness.
