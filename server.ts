import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { computeAnalyticsSummary } from './server/analytics.ts';
import { handleAssistantMessage } from './server/assistant.ts';
import { recommendationCache } from './server/cache.ts';
import { HybridRecommender } from './server/recommender.ts';
import {
  getAllFeedback,
  getAllInteractions,
  getAllProducts,
  getDatabaseHealth,
  getFeedbackStats,
  getProductById,
  getUserFeedback,
  getUserInteractions,
  getUserPersonas,
  incrementRecommendationMetrics,
  initializeStorage,
  invalidateProductsCache,
  recordFeedback,
  recordInteraction,
  removeFeedback,
  resetUserFeedback,
  resetUserInteractions,
  resolvePublicUserId,
} from './server/storage.ts';
import {
  AssistantChatMessage,
  FeedbackInput,
  InteractionSource,
  InteractionType,
  Product,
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
  'rating',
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

const recommenderCache = new WeakMap<Product[], HybridRecommender>();

function getSharedRecommender(): HybridRecommender {
  const products = getAllProducts();
  let recommender = recommenderCache.get(products);
  if (!recommender) {
    recommender = new HybridRecommender(products);
    recommenderCache.set(products, recommender);
  }
  return recommender;
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function sendInternalError(res: Response, error: unknown, fallback: string): void {
  console.error(fallback, error);
  res.status(500).json({ error: fallback });
}

function respondToError(res: Response, error: unknown, fallback: string): void {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  sendInternalError(res, error, fallback);
}

function requireObjectBody(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object.');
  }
  return body as Record<string, unknown>;
}

function pickString(source: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

function parseOptionalNumber(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'number' && typeof value !== 'string') {
    throw new HttpError(400, `${field} must be a number.`);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new HttpError(400, `${field} must be a number between ${min} and ${max}.`);
  }
  return parsed;
}

function parsePositiveLimit(raw: unknown, field: string, fallback: number, max: number): number {
  if (raw == null || raw === '') return fallback;
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    throw new HttpError(400, `${field} must be a number.`);
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 1 || parsed > max) {
    throw new HttpError(400, `${field} must be a whole number between 1 and ${max}.`);
  }
  return parsed;
}

function parseItemId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'A valid numeric item id is required.');
  }
  return id;
}

function parseCreateItemBody(body: unknown) {
  const source = requireObjectBody(body);
  const name = pickString(source, 'name');
  const category = pickString(source, 'category');
  if (!name) throw new HttpError(400, 'name is required and must be a non-empty string.');
  if (!category) throw new HttpError(400, 'category is required and must be a non-empty string.');

  const descriptionValue = source.description;
  const imageValue = source.image;
  const stockValue = source.stockStatus ?? source.stock_status;

  return {
    name,
    category,
    description:
      descriptionValue == null
        ? ''
        : typeof descriptionValue === 'string'
          ? descriptionValue.trim()
          : (() => {
              throw new HttpError(400, 'description must be a string.');
            })(),
    price: parseOptionalNumber(source.price, 'price', 0, 1_000_000),
    rating: parseOptionalNumber(source.rating, 'rating', 0, 5),
    image:
      imageValue == null
        ? null
        : typeof imageValue === 'string'
          ? imageValue.trim() || null
          : (() => {
              throw new HttpError(400, 'image must be a string.');
            })(),
    stockStatus:
      stockValue == null
        ? null
        : typeof stockValue === 'string'
          ? stockValue.trim() || null
          : (() => {
              throw new HttpError(400, 'stockStatus must be a string.');
            })(),
  };
}

function parseUpdateItemBody(body: unknown) {
  const source = requireObjectBody(body);
  const has = (key: string) => Object.prototype.hasOwnProperty.call(source, key);
  const allowed = ['name', 'category', 'description', 'price', 'rating', 'image', 'stockStatus'];
  if (!allowed.some((key) => has(key) || (key === 'stockStatus' && has('stock_status')))) {
    throw new HttpError(400, 'Provide at least one field to update.');
  }

  const updates: Record<string, unknown> = {};
  if (has('name')) {
    const value = pickString(source, 'name');
    if (!value) throw new HttpError(400, 'name must be a non-empty string.');
    updates.name = value;
  }
  if (has('category')) {
    const value = pickString(source, 'category');
    if (!value) throw new HttpError(400, 'category must be a non-empty string.');
    updates.category = value;
  }
  if (has('description')) {
    if (source.description != null && typeof source.description !== 'string') {
      throw new HttpError(400, 'description must be a string.');
    }
    updates.description = typeof source.description === 'string' ? source.description.trim() : null;
  }
  if (has('price')) updates.price = parseOptionalNumber(source.price, 'price', 0, 1_000_000);
  if (has('rating')) updates.rating = parseOptionalNumber(source.rating, 'rating', 0, 5);
  if (has('image')) {
    if (source.image != null && typeof source.image !== 'string') {
      throw new HttpError(400, 'image must be a string.');
    }
    updates.image = typeof source.image === 'string' ? source.image.trim() || null : null;
  }
  if (has('stockStatus') || has('stock_status')) {
    const value = source.stockStatus ?? source.stock_status;
    if (value != null && typeof value !== 'string') {
      throw new HttpError(400, 'stockStatus must be a string.');
    }
    updates.stockStatus = typeof value === 'string' ? value.trim() || null : null;
  }

  return updates;
}

function handleHealth(_req: Request, res: Response): void {
  try {
    res.json({
      status: 'ok',
      service: 'AI Recommendation Engine',
      api: 'Day 10 REST API',
      database: { connected: true, ...getDatabaseHealth() },
      cache: recommendationCache.stats(),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      service: 'AI Recommendation Engine',
      database: { connected: false },
      error: 'Database health check failed',
      timestamp: new Date().toISOString(),
    });
  }
}

function handleGetItems(_req: Request, res: Response): void {
  try {
    const items = getAllItems();
    res.json({ total: items.length, items });
  } catch (error) {
    sendInternalError(res, error, 'Failed to retrieve items.');
  }
}

function handleCreateItem(req: Request, res: Response): void {
  try {
    const item = createItem(parseCreateItemBody(req.body) as any);
    invalidateProductsCache();
    recommendationCache.clear();
    res.status(201).json({ item });
  } catch (error) {
    respondToError(res, error, 'Failed to create item.');
  }
}

function handleUpdateItem(req: Request, res: Response): void {
  try {
    const id = parseItemId(req.params.id);
    if (!getDbItemById(id)) throw new HttpError(404, `Item ${id} not found.`);
    const item = updateItem(id, parseUpdateItemBody(req.body));
    invalidateProductsCache();
    recommendationCache.clear();
    res.json({ item });
  } catch (error) {
    respondToError(res, error, 'Failed to update item.');
  }
}

function handleDeleteItem(req: Request, res: Response): void {
  try {
    const id = parseItemId(req.params.id);
    if (!getDbItemById(id)) throw new HttpError(404, `Item ${id} not found.`);
    deleteItem(id);
    invalidateProductsCache();
    recommendationCache.clear();
    res.json({ status: 'deleted', id });
  } catch (error) {
    respondToError(res, error, 'Failed to delete item.');
  }
}

type RecommendationPreferences = {
  categories: string[];
  interests: string[];
  maxPrice: number | null;
  minRating: number | null;
  excludeInteracted: boolean;
};

function parseStringArray(value: unknown, field: string): string[] {
  if (value == null || value === '') return [];
  if (!Array.isArray(value)) {
    throw new HttpError(400, `${field} must be an array of strings.`);
  }

  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') {
      throw new HttpError(400, `${field} must contain only strings.`);
    }
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (trimmed.length < 2 || trimmed.length > 40) {
      throw new HttpError(400, `Each ${field} entry must be between 2 and 40 characters.`);
    }
    if (result.some((existing) => existing.toLowerCase() === trimmed.toLowerCase())) continue;
    result.push(trimmed);
    if (result.length > 8) {
      throw new HttpError(400, `${field} may contain at most 8 entries.`);
    }
  }
  return result;
}

function parseRecommendationPreferences(source: Record<string, unknown>): RecommendationPreferences {
  const rawExclude = source.excludeInteracted;
  if (
    rawExclude != null &&
    typeof rawExclude !== 'boolean' &&
    rawExclude !== 'true' &&
    rawExclude !== 'false'
  ) {
    throw new HttpError(400, 'excludeInteracted must be a boolean.');
  }

  return {
    categories: parseStringArray(source.categories, 'categories'),
    interests: parseStringArray(source.interests ?? source.keywords, 'interests'),
    maxPrice: parseOptionalNumber(source.maxPrice, 'maxPrice', 0, 1_000_000),
    minRating: parseOptionalNumber(source.minRating, 'minRating', 0, 5),
    excludeInteracted: rawExclude === true || rawExclude === 'true',
  };
}

function interestOverlapScore(interests: string[], product: Product): number {
  if (interests.length === 0) return 0;

  const text = `${product.name} ${product.category} ${product.description} ${product.tags.join(' ')} ${product.specs.join(' ')}`.toLowerCase();
  let score = 0;

  for (const interest of interests) {
    const normalized = interest.toLowerCase();
    if (text.includes(normalized)) {
      score += 1;
      continue;
    }
    const words = normalized.split(/\s+/).filter((word) => word.length > 2);
    if (words.length > 0 && words.some((word) => text.includes(word))) {
      score += 0.5;
    }
  }

  return Math.min(1, score / interests.length);
}

function handleCreateRecommendations(req: Request, res: Response): void {
  try {
    const source = requireObjectBody(req.body ?? {});
    const userId = resolvePublicUserId(pickString(source, 'user_id', 'userId') || 'guest_new_user');
    const rawK = source.k ?? source.limit ?? 6;
    const k = parseOptionalNumber(rawK, 'k', 1, 12) ?? 6;
    const preferences = parseRecommendationPreferences(source);
    const preferenceKey = JSON.stringify([
      preferences.categories,
      preferences.interests,
      preferences.maxPrice,
      preferences.minRating,
      preferences.excludeInteracted,
    ]);
    const cacheKey = `recs:${userId}:k=${k}:${preferenceKey}`;
    const cached = recommendationCache.get<Omit<RecommendationsResponse, 'cacheHit'>>(cacheKey);

    if (cached) {
      incrementRecommendationMetrics(cached.recommendations.length);
      res.json({ ...cached, cacheHit: true });
      return;
    }

    const recommender = getSharedRecommender();
    const base = recommender.recommendForUser(
      userId,
      getAllInteractions(),
      Math.min(50, Math.max(k * 3, 12)),
      preferences.excludeInteracted,
      getAllFeedback(),
    );

    let recommendations = base.recommendations.filter((item) => {
      if (
        preferences.categories.length > 0 &&
        !preferences.categories.some(
          (category) => category.toLowerCase() === item.product.category.toLowerCase(),
        )
      ) {
        return false;
      }
      if (preferences.maxPrice != null && item.product.price > preferences.maxPrice) return false;
      if (preferences.minRating != null && item.product.rating < preferences.minRating) return false;
      return true;
    });

    const interestScores = new Map<string, number>();
    if (preferences.interests.length > 0) {
      for (const item of recommendations) {
        interestScores.set(item.product.id, interestOverlapScore(preferences.interests, item.product));
      }
      recommendations = recommendations
        .map((item) => {
          const overlap = interestScores.get(item.product.id) ?? 0;
          const score = Number(Math.min(1, item.score + 0.25 * overlap).toFixed(4));
          const interestText = preferences.interests
            .filter((interest) =>
              `${item.product.name} ${item.product.category} ${item.product.description} ${item.product.tags.join(' ')}`
                .toLowerCase()
                .includes(interest.toLowerCase()),
            )
            .slice(0, 2)
            .join(' and ');

          return {
            ...item,
            score,
            explanation:
              overlap > 0 && interestText
                ? `${item.explanation} Matches your interest in ${interestText}.`
                : item.explanation,
            breakdown: { ...item.breakdown, finalScore: score },
          };
        })
        .sort((a, b) => b.score - a.score);
    }

    const matchedPreferences = [...interestScores.values()].filter((score) => score > 0).length;
    recommendations = recommendations.slice(0, k);

    const payload: Omit<RecommendationsResponse, 'cacheHit'> = {
      ...base,
      recommendations,
      appliedFilters: preferences,
      matchedPreferences,
    };

    recommendationCache.set(cacheKey, payload);
    incrementRecommendationMetrics(recommendations.length);
    res.json({ ...payload, cacheHit: false });
  } catch (error) {
    respondToError(res, error, 'Failed to generate recommendations.');
  }
}

function parseFeedbackBody(body: unknown): FeedbackInput {
  const source = requireObjectBody(body);
  const userId = pickString(source, 'user_id', 'userId');
  const productId = pickString(source, 'product_id', 'productId', 'item_id', 'itemId');

  if (!userId) throw new HttpError(400, 'user_id is required.');
  if (!productId) throw new HttpError(400, 'product_id is required.');
  if (typeof source.helpful !== 'boolean') {
    throw new HttpError(400, 'helpful must be a boolean (true for Helpful, false for Not Helpful).');
  }

  const rating = parseOptionalNumber(source.rating, 'rating', 1, 5);
  if (rating != null && !Number.isInteger(rating)) {
    throw new HttpError(400, 'rating must be a whole number between 1 and 5.');
  }

  let comment: string | null = null;
  if (source.comment != null) {
    if (typeof source.comment !== 'string') {
      throw new HttpError(400, 'comment must be a string.');
    }
    comment = source.comment.trim() || null;
    if (comment && comment.length > 500) {
      throw new HttpError(400, 'comment must be 500 characters or fewer.');
    }
  }

  const requestedSource = pickString(source, 'source') || 'recommended';
  const feedbackSource = VALID_SOURCES.has(requestedSource as InteractionSource)
    ? (requestedSource as FeedbackInput['source'])
    : 'recommended';

  return {
    userId: resolvePublicUserId(userId.slice(0, 80)),
    productId,
    helpful: source.helpful,
    rating,
    comment,
    source: feedbackSource,
  };
}

function handlePostFeedback(req: Request, res: Response): void {
  try {
    const feedback = recordFeedback(parseFeedbackBody(req.body ?? {}));
    recommendationCache.clear();
    res.status(201).json({ status: 'saved', feedback });
  } catch (error) {
    if (error instanceof Error && error.message === 'DUPLICATE_FEEDBACK') {
      res.status(409).json({
        error: 'Feedback already exists for this recommendation. Duplicate submissions are not allowed.',
      });
      return;
    }
    respondToError(res, error, 'Failed to save recommendation feedback.');
  }
}

function handleGetFeedbackStats(_req: Request, res: Response): void {
  try {
    res.json(getFeedbackStats());
  } catch (error) {
    respondToError(res, error, 'Failed to load feedback statistics.');
  }
}

function handleGetFeedback(req: Request, res: Response): void {
  try {
    const userId = resolvePublicUserId(req.params.userId);
    const feedback = getUserFeedback(userId);
    res.json({ userId, total: feedback.length, feedback });
  } catch (error) {
    respondToError(res, error, 'Failed to retrieve feedback.');
  }
}

function handleDeleteFeedback(req: Request, res: Response): void {
  try {
    const userId = resolvePublicUserId(req.params.userId);
    const removed = resetUserFeedback(userId);
    recommendationCache.clear();
    res.json({ status: 'reset', userId, removed });
  } catch (error) {
    respondToError(res, error, 'Failed to reset feedback.');
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT ?? 3000);

  initializeStorage();

  // CORS runs before body parsing so even malformed JSON errors are readable cross-origin.
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(express.json());

  // 1. Health Check (existing /health plus Day 10 /api/health alias)
  app.get('/health', handleHealth);
  app.get('/api/health', handleHealth);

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
    const limit = parsePositiveLimit(req.query.k, 'k', 6, 12);
    const cacheKey = `popular:${limit}`;
    const cached = recommendationCache.get<ReturnType<HybridRecommender['getPopularRecommendations']>>(cacheKey);

    if (cached) {
      res.json({ cacheHit: true, recommendations: cached });
      return;
    }

    const recommender = getSharedRecommender();
    const recommendations = recommender.getPopularRecommendations(
      getAllInteractions(),
      limit,
      getAllFeedback(),
    );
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

    const limit = parsePositiveLimit(req.query.k, 'k', 4, 11);
    const cacheKey = `similar:${product_id}:${limit}`;
    const cached = recommendationCache.get<ReturnType<HybridRecommender['getSimilarProducts']>>(cacheKey);

    if (cached) {
      res.json({ productId: product_id, cacheHit: true, recommendations: cached });
      return;
    }

    const recommender = getSharedRecommender();
    const recommendations = recommender.getSimilarProducts(
      product_id,
      getAllInteractions(),
      limit,
      getAllFeedback(),
    );
    recommendationCache.set(cacheKey, recommendations);
    res.json({ productId: product_id, cacheHit: false, recommendations });
  });

  // 7a. Day 10 POST recommendations — uses the same hybrid engine and cache as the GET routes
  app.post('/api/recommendations', handleCreateRecommendations);

  // 7. Personalized Recommendations for User
  app.get('/api/recommendations/:user_id', (req, res) => {
    const user_id = resolvePublicUserId(req.params.user_id);
    const limit = parsePositiveLimit(req.query.k, 'k', 6, 12);
    const cacheKey = `recs:${user_id}:k=${limit}`;

    const cached = recommendationCache.get<Omit<RecommendationsResponse, 'cacheHit'>>(cacheKey);
    if (cached) {
      incrementRecommendationMetrics(cached.recommendations.length);
      res.json({ ...cached, cacheHit: true });
      return;
    }

    const recommender = getSharedRecommender();
    const result = recommender.recommendForUser(
      user_id,
      getAllInteractions(),
      limit,
      false,
      getAllFeedback(),
    );
    recommendationCache.set(cacheKey, result);
    incrementRecommendationMetrics(result.recommendations.length);
    res.json({ ...result, cacheHit: false });
  });

  // 8. Personalized Feed
  app.get('/api/feed/:user_id', (req, res) => {
    const user_id = resolvePublicUserId(req.params.user_id);
    const cacheKey = `feed:${user_id}`;
    const cached = recommendationCache.get<ReturnType<HybridRecommender['buildFeed']>>(cacheKey);

    if (cached) {
      res.json({ ...cached, cacheHit: true });
      return;
    }

    const recommender = getSharedRecommender();
    const feed = recommender.buildFeed(user_id, getAllInteractions(), getAllFeedback());
    recommendationCache.set(cacheKey, feed);
    res.json({ ...feed, cacheHit: false });
  });

  // 9. User Interactions Tracking (SQLite-backed)
  app.get('/api/interactions/:userId', (req, res) => {
    try {
      const items = getUserInteractions(req.params.userId);
      res.json({ userId: req.params.userId, total: items.length, interactions: items });
    } catch (error) {
      sendInternalError(res, error, 'Failed to retrieve interactions.');
    }
  });

  app.post('/api/interactions', (req, res) => {
    try {
      const source = requireObjectBody(req.body ?? {});
      const resolvedUserId = pickString(source, 'user_id', 'userId').slice(0, 80);
      const resolvedProductId = pickString(source, 'product_id', 'productId', 'item_id', 'itemId');
      const resolvedType = pickString(
        source,
        'interaction_type',
        'interactionType',
        'type',
      ) as InteractionType;
      const requestedSource = pickString(source, 'source') || 'catalog';
      const rating = parseOptionalNumber(source.rating, 'rating', 1, 5);

      if (!resolvedUserId) throw new HttpError(400, 'user_id is required.');
      if (!resolvedProductId) throw new HttpError(400, 'product_id is required.');
      if (!getProductById(resolvedProductId)) {
        throw new HttpError(404, `Product '${resolvedProductId}' not found.`);
      }
      if (!VALID_INTERACTION_TYPES.has(resolvedType)) {
        throw new HttpError(
          400,
          `Invalid interaction_type '${resolvedType}'. Expected one of: view, click, like, rating, add_to_cart, purchase.`,
        );
      }
      if (resolvedType === 'rating' && rating == null) {
        throw new HttpError(400, 'rating is required when interaction_type is "rating".');
      }

      const safeSource: InteractionSource = VALID_SOURCES.has(requestedSource as InteractionSource)
        ? (requestedSource as InteractionSource)
        : 'catalog';

      const publicUserId = resolvePublicUserId(resolvedUserId);
      const created = recordInteraction({
        userId: publicUserId,
        productId: resolvedProductId,
        interactionType: resolvedType,
        source: safeSource,
        rating,
      });

      recommendationCache.invalidateUser(publicUserId);

      res.status(201).json({
        status: 'recorded',
        interaction: created,
      });
    } catch (error) {
      respondToError(res, error, 'Failed to record interaction.');
    }
  });

  app.delete('/api/interactions/:userId', (req, res) => {
    try {
      const userId = resolvePublicUserId(req.params.userId);
      resetUserInteractions(userId);
      recommendationCache.invalidateUser(userId);
      res.json({ status: 'reset', userId });
    } catch (error) {
      sendInternalError(res, error, 'Failed to reset interactions.');
    }
  });

  // 9b. Recommendation Feedback (Day 12)
  app.post('/api/recommendations/feedback', handlePostFeedback);
  app.get('/api/recommendations/feedback/stats', handleGetFeedbackStats);
  app.get('/api/recommendations/feedback/:userId', handleGetFeedback);
  app.delete('/api/recommendations/feedback/:userId', handleDeleteFeedback);

  // 10. Analytics & Evaluation Metrics
  app.get('/api/analytics', (req, res) => {
    const k = parsePositiveLimit(req.query.k, 'k', 4, 10);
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
      console.error('Failed to create user:', error);
      res.status(500).json({ error: 'Failed to create user.' });
    }
  });

  // 11. Item CRUD APIs — Day 10 canonical routes with Day 9 aliases (shared handlers)
  app.get('/api/items', handleGetItems);
  app.post('/api/items', handleCreateItem);
  app.put('/api/items/:id', handleUpdateItem);
  app.delete('/api/items/:id', handleDeleteItem);

  app.get('/api/db/items', handleGetItems);
  app.post('/api/db/items', handleCreateItem);
  app.put('/api/db/items/:id', handleUpdateItem);
  app.delete('/api/db/items/:id', handleDeleteItem);

  app.get('/api/db/interactions', (req, res) => {
    try {
      const userIdRaw = req.query.user_id;
      const interactions = getDbInteractions();
      const filtered = userIdRaw
        ? interactions.filter((row: any) => String(row.user_id) === String(userIdRaw) || String(row.user_legacy_id ?? '') === String(userIdRaw))
        : interactions;
      res.json({ total: filtered.length, interactions: filtered });
    } catch (error) {
      console.error('Failed to retrieve interactions:', error);
      res.status(500).json({ error: 'Failed to retrieve interactions.' });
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

      const userId = resolvePublicUserId(
        String(body.userId ?? 'guest_new_user').trim().slice(0, 80) || 'guest_new_user',
      );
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
    .put { background: #FFFBEB; color: #92400E; }
    .delete { background: #FEF2F2; color: #991B1B; }
    code { font-family: monospace; font-size: 14px; }
    a { color: #9A3412; text-decoration: none; font-weight: 500; }
    a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <h1>AI Recommendation Engine API</h1>
  <p class="sub">Live REST endpoints for product catalog, interaction tracking, hybrid AI recommendations, caching, and offline evaluation. <a href="/">Return to Website →</a></p>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/health">/api/health</a></code> (alias <code>/health</code>) — Server + SQLite health, DB stats, cache stats</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/items">/api/items</a></code> (alias <code>/api/db/items</code>) — Read all SQLite items</div>
  <div class="endpoint"><span class="method post">POST</span><code>/api/items</code> — Create item. Body: <code>{"name":"Wireless Headphones","category":"Electronics","description":"Bluetooth wireless headphones"}</code></div>
  <div class="endpoint"><span class="method put">PUT</span><code>/api/items/{id}</code> — Update item name, category, description, price, rating, image or stockStatus</div>
  <div class="endpoint"><span class="method delete">DELETE</span><code>/api/items/{id}</code> — Delete item (FK cascade removes its interactions)</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/products">/api/products?q=&category=&sort=</a></code> — Searchable catalog backed by SQLite items</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/products/prod-audio-01">/api/products/{product_id}</a></code> — Single product details</div>
  <div class="endpoint"><span class="method post">POST</span><code>/api/recommendations</code> — Hybrid recommendations with optional preferences. Body: <code>{"user_id":"alex_chen","k":6,"categories":["Audio"],"interests":["wireless"],"maxPrice":20000,"minRating":4.5,"excludeInteracted":true}</code></div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/recommendations/alex_chen">/api/recommendations/{user_id}</a></code> — Hybrid personalized recommendations (or popular fallback for new users)</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/recommendations/similar/prod-audio-01">/api/recommendations/similar/{product_id}</a></code> — Vector cosine similar items</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/recommendations/popular">/api/recommendations/popular</a></code> — Popular & top-rated fallback items</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/feed/alex_chen">/api/feed/{user_id}</a></code> — Personalized feed (Recommended, Popular, Recently Viewed, Similar)</div>
  <div class="endpoint"><span class="method post">POST</span><code>/api/interactions</code> — Track view, click, like, rating, add_to_cart, or purchase</div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/interactions/alex_chen">/api/interactions/{userId}</a></code> — SQLite interaction history for a user</div>
  <div class="endpoint"><span class="method post">POST</span><code>/api/recommendations/feedback</code> — Save Helpful/Not Helpful feedback. Body: <code>{"user_id":"alex_chen","product_id":"prod-audio-01","helpful":true,"rating":5,"comment":"Great match","source":"recommended"}</code></div>
  <div class="endpoint"><span class="method get">GET</span><code><a href="/api/recommendations/feedback/stats">/api/recommendations/feedback/stats</a></code> — Real feedback totals, positive %, average rating, and most-liked recommendations</div>
  <div class="endpoint"><span class="method get">GET</span><code>/api/recommendations/feedback/{userId}</code> — Feedback saved by one user</div>
  <div class="endpoint"><span class="method delete">DELETE</span><code>/api/recommendations/feedback/{userId}</code> — Reset a user's feedback (test/reset helper)</div>
   <div class="endpoint"><span class="method get">GET</span><code><a href="/api/analytics">/api/analytics</a></code> — CTR, Precision@K, Recall@K, Catalog Coverage, and Category stats</div>
   <div class="endpoint"><span class="method post">POST</span><code>/api/db/users</code> — Create DB user (Day 9 CRUD)</div>

  <div class="endpoint"><span class="method post">POST</span><code>/api/assistant</code> — AI Shopping Assistant chat; secure server-side Gemini with catalog-engine fallback. Body: <code>{"message":"...","userId":"alex_chen","history":[]}</code></div>
</body>
</html>`);
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const err = error as { type?: string; message?: string };
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request body is too large.' });
      return;
    }
    console.error('Unhandled API error:', error);
    res.status(500).json({ error: 'Internal server error.' });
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
