import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { computeAnalyticsSummary } from './server/analytics.ts';
import { handleAssistantMessage } from './server/assistant.ts';
import { recommendationCache } from './server/cache.ts';
import { HybridRecommender } from './server/recommender.ts';
import {
  getAllInteractions,
  getAllProducts,
  getDatabaseHealth,
  getProductById,
  getUserInteractions,
  getUserPersonas,
  incrementRecommendationMetrics,
  initializeStorage,
  recordInteraction,
  resetUserInteractions,
} from './server/storage.ts';
import {
  AssistantChatMessage,
  InteractionSource,
  InteractionType,
  RecommendationsResponse,
} from './server/types.ts';
import {
  createItem,
  createUser,
  deleteItem,
  getAllItems,
  getAllInteractions as getDbInteractions,
  getItemById as getDbItemById,
  getUserByEmail,
  updateItem,
} from './backend/database.js';

dotenv.config({ path: '.env.local' });
dotenv.config();

const VALID_INTERACTION_TYPES = new Set<InteractionType>([
  'view',
  'click',
  'like',
  'add_to_cart',
  'purchase',
]);

const VALID_SOURCES = new Set<InteractionSource>([
  'catalog',
  'recommended',
  'feed',
  'similar',
  'popular',
]);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT ?? 3000);

  initializeStorage();

  app.use(express.json());

  // CORS headers for local API consumers
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // 1. Health Check
  app.get('/health', (_req, res) => {
    try {
      const db = getDatabaseHealth();
      res.json({
        status: 'ok',
        service: 'AI Recommendation Engine',
        database: { connected: true, ...db },
        cache: recommendationCache.stats(),
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      res.status(500).json({
        status: 'error',
        service: 'AI Recommendation Engine',
        database: { connected: false },
        error: error instanceof Error ? error.message : 'Database health check failed',
        timestamp: new Date().toISOString(),
      });
    }
  });

  // 2. Users / Personas
  app.get('/api/users', (_req, res) => {
    const personas = getUserPersonas();
    const interactions = getAllInteractions();
    const enriched = personas.map((p) => ({
      ...p,
      interactionCount: interactions.filter((i) => i.userId === p.id).length,
    }));
    res.json({ users: enriched });
  });

  // 3. Product Catalog with Search, Category, and Sort
  app.get('/api/products', (req, res) => {
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const category = String(req.query.category ?? '').trim();
    const sort = String(req.query.sort ?? 'popular').trim();

    let items = [...getAllProducts()];

    if (category && category !== 'All') {
      items = items.filter((p) => p.category.toLowerCase() === category.toLowerCase());
    }

    if (q) {
      items = items.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }

    if (sort === 'price_asc') {
      items.sort((a, b) => a.price - b.price);
    } else if (sort === 'price_desc') {
      items.sort((a, b) => b.price - a.price);
    } else if (sort === 'rating') {
      items.sort((a, b) => b.rating - a.rating);
    } else {
      items.sort((a, b) => b.popularityScore - a.popularityScore);
    }

    res.json({
      total: items.length,
      categories: ['All', 'Audio', 'Workspace', 'Home & Living', 'Carry & Travel'],
      products: items,
    });
  });

  // 4. Single Product Detail
  app.get('/api/products/:product_id', (req, res) => {
    const product = getProductById(req.params.product_id);
    if (!product) {
      res.status(404).json({ error: `Product '${req.params.product_id}' not found.` });
      return;
    }
    res.json({ product });
  });

  // 5. Popular Products (Fallback & Trending) — registered BEFORE :user_id route
  app.get('/api/recommendations/popular', (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.k ?? 6), 1), 12);
    const cacheKey = `popular:${limit}`;
    const cached = recommendationCache.get<ReturnType<HybridRecommender['getPopularRecommendations']>>(cacheKey);

    if (cached) {
      res.json({ cacheHit: true, recommendations: cached });
      return;
    }

    const recommender = new HybridRecommender(getAllProducts());
    const recommendations = recommender.getPopularRecommendations(getAllInteractions(), limit);
    recommendationCache.set(cacheKey, recommendations);
    res.json({ cacheHit: false, recommendations });
  });

  // 6. Similar Products (Vector Cosine Similarity)
  app.get('/api/recommendations/similar/:product_id', (req, res) => {
    const { product_id } = req.params;
    const target = getProductById(product_id);
    if (!target) {
      res.status(404).json({ error: `Product '${product_id}' not found.` });
      return;
    }

    const limit = Math.min(Math.max(Number(req.query.k ?? 4), 1), 11);
    const cacheKey = `similar:${product_id}:${limit}`;
    const cached = recommendationCache.get<ReturnType<HybridRecommender['getSimilarProducts']>>(cacheKey);

    if (cached) {
      res.json({ productId: product_id, cacheHit: true, recommendations: cached });
      return;
    }

    const recommender = new HybridRecommender(getAllProducts());
    const recommendations = recommender.getSimilarProducts(
      product_id,
      getAllInteractions(),
      limit,
    );
    recommendationCache.set(cacheKey, recommendations);
    res.json({ productId: product_id, cacheHit: false, recommendations });
  });

  // 7. Personalized Recommendations for User
  app.get('/api/recommendations/:user_id', (req, res) => {
    const { user_id } = req.params;
    const limit = Math.min(Math.max(Number(req.query.k ?? 6), 1), 12);
    const cacheKey = `recs:${user_id}:k=${limit}`;

    const cached = recommendationCache.get<Omit<RecommendationsResponse, 'cacheHit'>>(cacheKey);
    if (cached) {
      incrementRecommendationMetrics(cached.recommendations.length);
      res.json({ ...cached, cacheHit: true });
      return;
    }

    const recommender = new HybridRecommender(getAllProducts());
    const result = recommender.recommendForUser(user_id, getAllInteractions(), limit, false);
    recommendationCache.set(cacheKey, result);
    incrementRecommendationMetrics(result.recommendations.length);
    res.json({ ...result, cacheHit: false });
  });

  // 8. Personalized Feed
  app.get('/api/feed/:user_id', (req, res) => {
    const { user_id } = req.params;
    const cacheKey = `feed:${user_id}`;
    const cached = recommendationCache.get<ReturnType<HybridRecommender['buildFeed']>>(cacheKey);

    if (cached) {
      res.json({ ...cached, cacheHit: true });
      return;
    }

    const recommender = new HybridRecommender(getAllProducts());
    const feed = recommender.buildFeed(user_id, getAllInteractions());
    recommendationCache.set(cacheKey, feed);
    res.json({ ...feed, cacheHit: false });
  });

  // 9. User Interactions Tracking
  app.get('/api/interactions/:user_id', (req, res) => {
    const items = getUserInteractions(req.params.user_id);
    res.json({ userId: req.params.user_id, total: items.length, interactions: items });
  });

  app.post('/api/interactions', (req, res) => {
    const { user_id, userId, product_id, productId, interaction_type, interactionType, source } =
      req.body ?? {};

    const resolvedUserId = String(user_id ?? userId ?? '').trim();
    const resolvedProductId = String(product_id ?? productId ?? '').trim();
    const resolvedType = String(interaction_type ?? interactionType ?? '').trim() as InteractionType;
    const resolvedSource = String(source ?? 'catalog').trim() as InteractionSource;

    if (!resolvedUserId) {
      res.status(400).json({ error: 'user_id is required.' });
      return;
    }

    if (!resolvedProductId || !getProductById(resolvedProductId)) {
      res.status(404).json({ error: `Product '${resolvedProductId}' not found.` });
      return;
    }

    if (!VALID_INTERACTION_TYPES.has(resolvedType)) {
      res.status(400).json({
        error: `Invalid interaction_type '${resolvedType}'. Expected one of: view, click, like, add_to_cart, purchase.`,
      });
      return;
    }

    const safeSource: InteractionSource = VALID_SOURCES.has(resolvedSource)
      ? resolvedSource
      : 'catalog';

    const created = recordInteraction({
      userId: resolvedUserId,
      productId: resolvedProductId,
      interactionType: resolvedType,
      source: safeSource,
    });

    recommendationCache.invalidateUser(resolvedUserId);

    res.status(201).json({
      status: 'recorded',
      interaction: created,
    });
  });

  app.delete('/api/interactions/:user_id', (req, res) => {
    const { user_id } = req.params;
    resetUserInteractions(user_id);
    recommendationCache.invalidateUser(user_id);
    res.json({ status: 'reset', userId: user_id });
  });

  // 10. Analytics & Evaluation Metrics
  app.get('/api/analytics', (req, res) => {
    const k = Math.min(Math.max(Number(req.query.k ?? 4), 1), 10);
    const summary = computeAnalyticsSummary(k);
    res.json(summary);
  });

  // 11. Database CRUD APIs (Day 9)
  app.post('/api/db/users', (req, res) => {
    try {
      const { name, email } = req.body ?? {};
      if (!name || !email) {
        res.status(400).json({ error: 'name and email are required.' });
        return;
      }
      const existing = getUserByEmail(String(email));
      if (existing) {
        res.status(409).json({ error: 'A user with this email already exists.', user: existing });
        return;
      }
      const user = createUser({ name: String(name), email: String(email) });
      res.status(201).json({ user });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create user.' });
    }
  });

  app.get('/api/db/items', (_req, res) => {
    try {
      const items = getAllItems();
      res.json({ total: items.length, items });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to retrieve items.' });
    }
  });

  app.post('/api/db/items', (req, res) => {
    try {
      const { name, category, description, price, rating, image, stockStatus } = req.body ?? {};
      if (!name || !category) {
        res.status(400).json({ error: 'name and category are required.' });
        return;
      }
      const item = createItem({
        name: String(name),
        category: String(category),
        description: description == null ? '' : String(description),
        price: price == null ? null : Number(price),
        rating: rating == null ? null : Number(rating),
        image: image == null ? null : String(image),
        stockStatus: stockStatus == null ? null : String(stockStatus),
      } as any);
      res.status(201).json({ item });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create item.' });
    }
  });

  app.put('/api/db/items/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'A valid numeric item id is required.' });
        return;
      }
      const existing = getDbItemById(id);
      if (!existing) {
        res.status(404).json({ error: `Item ${id} not found.` });
        return;
      }
      const { name, category, description, price, rating, image, stockStatus } = req.body ?? {};
      const updated = updateItem(id, {
        name,
        category,
        description,
        price,
        rating,
        image,
        stockStatus,
      });
      res.json({ item: updated });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update item.' });
    }
  });

  app.delete('/api/db/items/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'A valid numeric item id is required.' });
        return;
      }
      const deleted = deleteItem(id);
      if (!deleted) {
        res.status(404).json({ error: `Item ${id} not found.` });
        return;
      }
      res.json({ status: 'deleted', id });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete item.' });
    }
  });

  app.get('/api/db/interactions', (req, res) => {
    try {
      const userIdRaw = req.query.user_id;
      const interactions = getDbInteractions();
      const filtered = userIdRaw
        ? interactions.filter((row: any) => String(row.user_id) === String(userIdRaw) || String(row.user_legacy_id ?? '') === String(userIdRaw))
        : interactions;
      res.json({ total: filtered.length, interactions: filtered });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to retrieve interactions.' });
    }
  });

  // 12. AI Shopping Assistant conversations
  app.post('/api/assistant', async (req, res) => {
    try {
      const body = req.body ?? {};
      const message = String(body.message ?? '').trim();

      if (!message) {
        res.status(400).json({ error: 'message is required.' });
        return;
      }
      if (message.length > 1000) {
        res.status(400).json({ error: 'message must be 1000 characters or fewer.' });
        return;
      }

      const userId = String(body.userId ?? 'guest_new_user').trim().slice(0, 80) || 'guest_new_user';
      const rawHistory: unknown = body.history;
      const history: AssistantChatMessage[] = Array.isArray(rawHistory)
        ? (rawHistory as unknown[])
            .filter((item: unknown): item is AssistantChatMessage => {
              if (!item || typeof item !== 'object') return false;
              const candidate = item as Partial<AssistantChatMessage>;
              return (
                (candidate.role === 'user' || candidate.role === 'assistant') &&
                typeof candidate.content === 'string'
              );
            })
            .slice(-8)
            .map((item) => ({ role: item.role, content: item.content.slice(0, 600) }))
        : [];

      const result = await handleAssistantMessage({ message, userId, history });
      res.json(result);
    } catch (err) {
      console.error('Shopping assistant endpoint error:', err);
      res.status(500).json({
        error: 'Shopping assistant is unavailable right now. Please retry.',
      });
    }
  });

  // 12. Interactive API Documentation (/docs)
  app.get('/docs', (_req, res) => {
    res.type('html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>AI Recommendation Engine — API Docs</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #FAF9F6; color: #141413; max-width: 900px; margin: 40px auto; padding: 0 24px; line-height: 1.6; }
    h1 { font-size: 28px; margin-bottom: 8px; }
    .sub { color: #57534E; margin-bottom: 32px; }
    .endpoint { background: #FFFFFF; border: 1px solid #E6E2DA; border-radius: 10px; padding: 16px 20px; margin-bottom: 14px; }
    .method { font-family: monospace; font-weight: 700; font-size: 13px; padding: 3px 8px; border-radius: 5px; margin-right: 10px; }
    .get { background: #ECFDF5; color: #065F46; }
    .post { background: #EFF6FF; color: #1E40AF; }
    code { font-family: monospace; font-size: 14px; }
    a { color: #9A3412; text-decoration: none; font-weight: 500; }
    a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <h1>AI Recommendation Engine API</h1>
  <p class="sub">Live REST endpoints for product catalog, interaction tracking, hybrid AI recommendations, caching, and offline evaluation. <a href="/">Return to Website →</a></p>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/health">/health</a></code> — Server health & cache statistics</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/products">/api/products?q=&category=&sort=</a></code> — Searchable & filterable product catalog</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/products/prod-audio-01">/api/products/{product_id}</a></code> — Single product details</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/recommendations/alex_chen">/api/recommendations/{user_id}</a></code> — Hybrid personalized recommendations (or popular fallback for new users)</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/recommendations/similar/prod-audio-01">/api/recommendations/similar/{product_id}</a></code> — Vector cosine similar items</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/recommendations/popular">/api/recommendations/popular</a></code> — Popular & top-rated fallback items</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/feed/alex_chen">/api/feed/{user_id}</a></code> — Personalized feed (Recommended, Popular, Recently Viewed, Similar)</div>
  <div class="endpoint"><span class="method post">POST</span><code>/api/interactions</code> — Track view, click, like, add_to_cart, or purchase</div>
   <div class="endpoint"><span class="method get">GET</span><code><a href="/api/analytics">/api/analytics</a></code> — CTR, Precision@K, Recall@K, Catalog Coverage, and Category stats</div>
   <div class="endpoint"><span class="method post">POST</span><code>/api/db/users</code> — Create DB user (Day 9 CRUD)</div>

  <div class="endpoint"><span class="method get">GET</span><code>/api/db/items</code> — Read DB items</div>

  <div class="endpoint"><span class="method post">POST</span><code>/api/db/items</code> — Create DB item</div>

  <div class="endpoint"><span class="method post">POST</span><code>/api/assistant</code> — AI Shopping Assistant chat; secure server-side Gemini with catalog-engine fallback. Body: <code>{"message":"...","userId":"alex_chen","history":[]}</code></div>
</body>
</html>`);
  });

  // Vite dev middleware vs Production static serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Recommendation Engine listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
