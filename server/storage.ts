import fs from 'fs';
import path from 'path';
import { PRODUCTS, SEED_INTERACTIONS, USER_PERSONAS } from './data.ts';
import {
  FeedbackInput,
  FeedbackItem,
  FeedbackStats,
  Interaction,
  InteractionSource,
  InteractionType,
  Product,
  UserPersona,
} from './types.ts';
import {
  closeDatabase,
  createInteraction as dbCreateInteraction,
  createRecommendationFeedback as dbCreateRecommendationFeedback,
  deleteInteractionsByUserId,
  deleteRecommendationFeedbackByUserAndItem,
  deleteRecommendationFeedbackByUserId,
  getAllInteractions as dbGetAllInteractions,
  getAllItems as dbGetAllItems,
  getAllRecommendationFeedback as dbGetAllRecommendationFeedback,
  getDb,
  getDbStats,
  getInteractionsByUserId,
  getItemByLegacyId,
  getItemById,
  getRecommendationFeedbackByUserAndItem,
  getRecommendationFeedbackByUserId,
  getRecommendationFeedbackStats as dbGetRecommendationFeedbackStats,
  getUserById,
  getUserByLegacyId,
  initializeDatabase,
  upsertUser,
} from '../backend/database.js';

const CATEGORY_PROFILES: Record<
  string,
  { tags: string[]; specs: string[]; semanticVector: number[] }
> = {
  Audio: {
    tags: ['audio', 'wireless', 'sound', 'minimalist'],
    specs: ['Curated Audio'],
    semanticVector: [0.9, 0.1, 0.1, 0.1, 0.4, 0.75, 0.5, 0.3, 0.85, 0.4],
  },
  Workspace: {
    tags: ['workspace', 'desk', 'productivity', 'minimalist'],
    specs: ['Des Essential'],
    semanticVector: [0.1, 0.9, 0.2, 0.0, 0.2, 0.4, 0.6, 0.1, 0.9, 0.4],
  },
  'Home & Living': {
    tags: ['home', 'living', 'ambient', 'minimalist'],
    specs: ['Home Essential'],
    semanticVector: [0.1, 0.2, 0.75, 0.7, 0.1, 0.2, 0.3, 0.75, 0.85, 0.4],
  },
  'Carry & Travel': {
    tags: ['travel', 'carry', 'portable', 'minimalist'],
    specs: ['Travel Essential'],
    semanticVector: [0.1, 0.3, 0.1, 0.2, 0.95, 0.35, 0.5, 0.35, 0.85, 0.4],
  },
};

const DEFAULT_CATEGORY_PROFILE = {
  tags: ['curated', 'minimalist'],
  specs: ['Curated Item'],
  semanticVector: [0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.6, 0.3],
};

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEGACY_JSON_FILE = path.join(DATA_DIR, 'store.json');
const MIGRATION_FLAG_KEY = 'legacy_store_migrated_v1';

let initialized = false;
let initError: Error | null = null;
let productsCache: Product[] | null = null;

function toIsoTimestamp(value: string | null | undefined): string {
  if (!value) return new Date().toISOString();
  const raw = String(value);
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const withZone = /Z$|[+-]\d{2}:?\d{2}$/.test(normalized) ? normalized : `${normalized}Z`;
  const date = new Date(withZone);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function ensureMetric(key: string, defaultValue = 0): void {
  getDb()
    .prepare(
      `INSERT INTO app_metrics (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO NOTHING`,
    )
    .run(key, defaultValue);
}

function getMetric(key: string): number {
  const row = getDb().prepare('SELECT value FROM app_metrics WHERE key = ?').get(key) as
    | { value: number }
    | undefined;
  return Number(row?.value ?? 0);
}

function setMetric(key: string, value: number): void {
  getDb()
    .prepare(
      `INSERT INTO app_metrics (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`,
    )
    .run(key, Math.max(0, Math.floor(value)));
}

function incrementMetric(key: string, delta: number): void {
  ensureMetric(key, 0);
  getDb()
    .prepare(
      `UPDATE app_metrics
       SET value = MAX(0, value + ?), updated_at = CURRENT_TIMESTAMP
       WHERE key = ?`,
    )
    .run(Math.floor(delta), key);
}

function seedUsers(): void {
  const insert = getDb().prepare(`
    INSERT INTO users (name, email, legacy_id)
    VALUES (?, ?, ?)
    ON CONFLICT(email) DO NOTHING
  `);

  for (const persona of USER_PERSONAS) {
    insert.run(persona.name, `${persona.id}@local.atelier`, persona.id);
  }
}

function seedItems(): void {
  const insert = getDb().prepare(`
    INSERT INTO items (name, category, description, legacy_id, price, rating, image, stock_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(legacy_id) DO NOTHING
  `);

  for (const product of PRODUCTS) {
    insert.run(
      product.name,
      product.category,
      product.description,
      product.id,
      product.price,
      product.rating,
      product.image,
      product.stockStatus,
    );
  }
}

function seedDefaultInteractions(): void {
  const countRow = getDb().prepare('SELECT COUNT(*) AS count FROM interactions').get() as { count: number };
  if (Number(countRow.count) > 0) return;

  for (const seed of SEED_INTERACTIONS) {
    const user = getUserByLegacyId(seed.userId);
    const item = getItemByLegacyId(seed.productId);
    if (!user || !item) continue;

    dbCreateInteraction({
      userId: user.id,
      itemId: item.id,
      interactionType: seed.interactionType,
      rating: null,
      source: seed.source ?? 'catalog',
      createdAt: seed.timestamp,
    } as any);
  }
}

function migrateLegacyStoreJson(): void {
  if (getMetric(MIGRATION_FLAG_KEY) === 1) return;
  if (!fs.existsSync(LEGACY_JSON_FILE)) {
    setMetric(MIGRATION_FLAG_KEY, 1);
    return;
  }

  try {
    const raw = fs.readFileSync(LEGACY_JSON_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as {
      interactions?: Array<{
        userId?: string;
        productId?: string;
        interactionType?: InteractionType;
        source?: InteractionSource;
        timestamp?: string;
      }>;
      recommendationRequests?: number;
      recommendationImpressions?: number;
    };

    const legacyInteractions = Array.isArray(parsed.interactions) ? parsed.interactions : [];
    for (const item of legacyInteractions) {
      if (!item?.userId || !item?.productId || !item?.interactionType) continue;
      const user =
        getUserByLegacyId(item.userId) ??
        upsertUser({
          name: String(item.userId),
          email: `${String(item.userId).toLowerCase().replace(/[^a-z0-9]+/g, '_')}@local.atelier`,
          legacyId: String(item.userId),
        } as any);
      const product = getItemByLegacyId(item.productId);
      if (!user || !product) continue;

      const exists = getDb()
        .prepare(
          `SELECT 1 FROM interactions
           WHERE user_id = ? AND item_id = ? AND interaction_type = ? AND created_at = ?
           LIMIT 1`,
        )
        .get(user.id, product.id, item.interactionType, toIsoTimestamp(item.timestamp));

      if (!exists) {
        dbCreateInteraction({
          userId: user.id,
          itemId: product.id,
          interactionType: item.interactionType,
          rating: null,
          source: item.source ?? 'catalog',
          createdAt: toIsoTimestamp(item.timestamp),
        } as any);
      }
    }

    if (typeof parsed.recommendationRequests === 'number') {
      setMetric('recommendationRequests', Math.max(getMetric('recommendationRequests'), parsed.recommendationRequests));
    }
    if (typeof parsed.recommendationImpressions === 'number') {
      setMetric(
        'recommendationImpressions',
        Math.max(getMetric('recommendationImpressions'), parsed.recommendationImpressions),
      );
    }
    setMetric(MIGRATION_FLAG_KEY, 1);
  } catch (error) {
    console.error('Legacy store.json migration failed:', error);
  }
}

export function initializeStorage(): void {
  if (initialized) return;
  if (initError) throw initError;

  try {
    initializeDatabase();
    ensureMetric('recommendationRequests', 14);
    ensureMetric('recommendationImpressions', 56);
    ensureMetric(MIGRATION_FLAG_KEY, 0);
    seedUsers();
    seedItems();
    seedDefaultInteractions();
    migrateLegacyStoreJson();
    initialized = true;
  } catch (error) {
    initError = error instanceof Error ? error : new Error(String(error));
    throw initError;
  }
}

function ensureInitialized(): void {
  if (!initialized) initializeStorage();
}

function mapInteractionRow(row: any): Interaction {
  return {
    id: String(row.id),
    userId: String(row.user_legacy_id ?? row.user_id),
    productId: String(row.item_legacy_id ?? row.item_id),
    interactionType: row.interaction_type as InteractionType,
    source: (row.source ?? 'catalog') as InteractionSource,
    rating: row.rating == null ? null : Number(row.rating),
    timestamp: toIsoTimestamp(row.created_at),
  };
}

function mapFeedbackRow(row: any): FeedbackItem {
  return {
    id: String(row.id),
    userId: String(row.user_legacy_id ?? row.user_id),
    productId: String(row.item_legacy_id ?? row.item_id),
    helpful: Number(row.helpful) === 1,
    rating: row.rating == null ? null : Number(row.rating),
    comment: row.comment == null ? null : String(row.comment),
    source: (row.source ?? 'recommended') as FeedbackItem['source'],
    timestamp: toIsoTimestamp(row.created_at),
  };
}

function finiteNumber(value: unknown, fallback: number): number {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function buildProductFromItemRow(row: any): Product {
  const legacyProduct = PRODUCTS.find((p) => p.id === String(row.legacy_id ?? ''));
  const category = String(row.category ?? legacyProduct?.category ?? '').trim() || 'Home & Living';
  const profile = CATEGORY_PROFILES[category] ?? DEFAULT_CATEGORY_PROFILE;
  const name = String(row.name ?? legacyProduct?.name ?? '').trim() || `Item ${row.id}`;
  const description = String(row.description ?? legacyProduct?.description ?? '').trim();
  const text = `${name} ${description}`.toLowerCase();
  const semanticVector = [...(legacyProduct?.semanticVector ?? profile.semanticVector)];

  if (!legacyProduct) {
    if (/wireless|bluetooth/.test(text)) semanticVector[5] = Math.min(1, semanticVector[5] + 0.3);
    if (/aluminum|metal|steel/.test(text)) semanticVector[6] = Math.min(1, semanticVector[6] + 0.3);
    if (/walnut|ceramic|wood|organic/.test(text)) {
      semanticVector[7] = Math.min(1, semanticVector[7] + 0.3);
    }
    if (/travel|portable/.test(text)) semanticVector[4] = Math.min(1, semanticVector[4] + 0.3);
  }

  return {
    id: String(row.legacy_id ?? row.id),
    name,
    category: category as Product['category'],
    price: finiteNumber(row.price, legacyProduct?.price ?? 0),
    rating: Math.max(0, Math.min(5, finiteNumber(row.rating, legacyProduct?.rating ?? 0))),
    reviewCount: legacyProduct?.reviewCount ?? 0,
    description,
    specs: legacyProduct?.specs ?? profile.specs,
    tags: legacyProduct?.tags ?? profile.tags,
    image: String(row.image ?? legacyProduct?.image ?? ''),
    stockStatus: (String(row.stock_status ?? legacyProduct?.stockStatus ?? 'In Stock') ===
    'Limited Run'
      ? 'Limited Run'
      : 'In Stock') as Product['stockStatus'],
    popularityScore: legacyProduct?.popularityScore ?? 0.5,
    semanticVector,
  };
}

export function getAllProducts(): Product[] {
  ensureInitialized();
  if (!productsCache) {
    productsCache = (dbGetAllItems() as any[]).map(buildProductFromItemRow);
  }
  return productsCache;
}

export function invalidateProductsCache(): void {
  productsCache = null;
}

export function getProductById(productId: string): Product | undefined {
  ensureInitialized();
  const record = resolveItemRecord(productId);
  return record ? buildProductFromItemRow(record) : undefined;
}

export function getUserPersonas(): UserPersona[] {
  return USER_PERSONAS;
}

export function getAllInteractions(): Interaction[] {
  ensureInitialized();
  const rows = dbGetAllInteractions() as any[];
  return rows
    .map(mapInteractionRow)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}

function resolveUserRecord(userId: string) {
  return getUserByLegacyId(userId) ?? (/^\d+$/.test(userId) ? getUserById(Number(userId)) : null);
}

function resolveItemRecord(productId: string) {
  return getItemByLegacyId(productId) ?? (/^\d+$/.test(productId) ? getItemById(Number(productId)) : null);
}

export function resolvePublicUserId(userId: string): string {
  ensureInitialized();
  return String(resolveUserRecord(userId)?.legacy_id ?? userId);
}

export function getUserInteractions(userId: string): Interaction[] {
  ensureInitialized();
  const user = resolveUserRecord(userId);
  if (!user) return [];
  const rows = getInteractionsByUserId(user.id) as any[];
  return rows
    .map(mapInteractionRow)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}

export function recordInteraction(input: {
  userId: string;
  productId: string;
  interactionType: InteractionType;
  source?: InteractionSource;
  rating?: number | null;
}): Interaction {
  ensureInitialized();

  const user =
    resolveUserRecord(input.userId) ??
    upsertUser({
      name: String(input.userId),
      email: `${String(input.userId).toLowerCase().replace(/[^a-z0-9]+/g, '_')}@local.atelier`,
      legacyId: String(input.userId),
    } as any);
  const item = resolveItemRecord(input.productId);
  if (!item) {
    throw new Error(`Product '${input.productId}' not found in database.`);
  }

  const created = dbCreateInteraction({
    userId: user.id,
    itemId: item.id,
    interactionType: input.interactionType,
    rating: input.rating ?? null,
    source: input.source ?? 'catalog',
    createdAt: new Date().toISOString(),
  } as any);

  return mapInteractionRow(created);
}

export function recordFeedback(input: FeedbackInput): FeedbackItem {
  ensureInitialized();

  const user =
    resolveUserRecord(input.userId) ??
    upsertUser({
      name: String(input.userId),
      email: `${String(input.userId).toLowerCase().replace(/[^a-z0-9]+/g, '_')}@local.atelier`,
      legacyId: String(input.userId),
    } as any);
  const item = resolveItemRecord(input.productId);
  if (!item) {
    throw new Error(`Product '${input.productId}' not found in database.`);
  }

  if (getRecommendationFeedbackByUserAndItem(user.id, item.id)) {
    throw new Error('DUPLICATE_FEEDBACK');
  }

  const created = dbCreateRecommendationFeedback({
    userId: user.id,
    itemId: item.id,
    helpful: input.helpful,
    rating: input.rating ?? null,
    comment: input.comment ?? null,
    source: input.source ?? 'recommended',
    createdAt: new Date().toISOString(),
  } as any);

  return mapFeedbackRow(created);
}

export function getAllFeedback(): FeedbackItem[] {
  ensureInitialized();
  return (dbGetAllRecommendationFeedback() as any[]).map(mapFeedbackRow);
}

export function getUserFeedback(userId: string): FeedbackItem[] {
  ensureInitialized();
  const user = resolveUserRecord(userId);
  if (!user) return [];
  return (getRecommendationFeedbackByUserId(user.id) as any[]).map(mapFeedbackRow);
}

export function resetUserFeedback(userId: string): number {
  ensureInitialized();
  const user = resolveUserRecord(userId);
  if (!user) return 0;
  return Number(deleteRecommendationFeedbackByUserId(user.id));
}

export function removeFeedback(userId: string, productId: string): boolean {
  ensureInitialized();
  const user = resolveUserRecord(userId);
  const item = resolveItemRecord(productId);
  if (!user || !item) return false;
  return Number(deleteRecommendationFeedbackByUserAndItem(user.id, item.id)) > 0;
}

export function getFeedbackStats(): FeedbackStats {
  ensureInitialized();
  const rows = dbGetRecommendationFeedbackStats() as any[];
  const total = rows.reduce((sum, row) => sum + Number(row.total), 0);
  const helpful = rows.reduce((sum, row) => sum + Number(row.helpful), 0);
  const rated = rows.filter((row) => row.average_rating != null);
  const ratingTotal = rated.reduce((sum, row) => sum + Number(row.average_rating) * Number(row.total), 0);
  const ratingCount = rated.reduce((sum, row) => sum + Number(row.total), 0);

  return {
    total,
    helpful,
    notHelpful: total - helpful,
    positivePercent: total > 0 ? Number(((helpful / total) * 100).toFixed(1)) : 0,
    averageRating: ratingCount > 0 ? Number((ratingTotal / ratingCount).toFixed(2)) : null,
    products: rows.map((row) => ({
      productId: String(row.item_legacy_id ?? row.item_id),
      productName: String(row.item_name),
      category: String(row.item_category) as Product['category'],
      total: Number(row.total),
      helpful: Number(row.helpful),
      notHelpful: Number(row.not_helpful),
      averageRating: row.average_rating == null ? null : Number(Number(row.average_rating).toFixed(2)),
      positivePercent: Number(((Number(row.helpful) / Number(row.total)) * 100).toFixed(1)),
    })),
  };
}

export function incrementRecommendationMetrics(impressionCount: number): void {
  ensureInitialized();
  incrementMetric('recommendationRequests', 1);
  incrementMetric('recommendationImpressions', impressionCount);
}

export function getRequestMetrics(): {
  recommendationRequests: number;
  recommendationImpressions: number;
} {
  ensureInitialized();
  return {
    recommendationRequests: getMetric('recommendationRequests'),
    recommendationImpressions: getMetric('recommendationImpressions'),
  };
}

export function resetUserInteractions(userId: string): void {
  ensureInitialized();
  const user = resolveUserRecord(userId);
  if (!user) return;
  deleteInteractionsByUserId(user.id);
}

export function getDatabaseHealth() {
  ensureInitialized();
  return getDbStats();
}

export function shutdownStorage(): void {
  closeDatabase();
  initialized = false;
  productsCache = null;
}
