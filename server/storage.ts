import fs from 'fs';
import path from 'path';
import { PRODUCTS, SEED_INTERACTIONS, USER_PERSONAS } from './data.ts';
import { Interaction, InteractionSource, InteractionType, Product, UserPersona } from './types.ts';
import {
  closeDatabase,
  createInteraction as dbCreateInteraction,
  deleteInteractionsByUserId,
  getAllInteractions as dbGetAllInteractions,
  getDb,
  getDbStats,
  getInteractionsByUserId,
  getItemByLegacyId,
  getUserByLegacyId,
  initializeDatabase,
  upsertUser,
} from '../backend/database.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEGACY_JSON_FILE = path.join(DATA_DIR, 'store.json');
const MIGRATION_FLAG_KEY = 'legacy_store_migrated_v1';

let initialized = false;
let initError: Error | null = null;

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
  ensureMetric(key, 0);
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
    ON CONFLICT(email) DO UPDATE SET
      name = excluded.name,
      legacy_id = COALESCE(users.legacy_id, excluded.legacy_id)
  `);

  for (const persona of USER_PERSONAS) {
    insert.run(persona.name, `${persona.id}@local.atelier`, persona.id);
  }
}

function seedItems(): void {
  const insert = getDb().prepare(`
    INSERT INTO items (name, category, description, legacy_id, price, rating, image, stock_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(legacy_id) DO UPDATE SET
      name = excluded.name,
      category = excluded.category,
      description = excluded.description,
      price = excluded.price,
      rating = excluded.rating,
      image = excluded.image,
      stock_status = excluded.stock_status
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
  } catch (error) {
    console.error('Legacy store.json migration failed:', error);
  } finally {
    setMetric(MIGRATION_FLAG_KEY, 1);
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
    timestamp: toIsoTimestamp(row.created_at),
  };
}

export function getAllProducts(): Product[] {
  return PRODUCTS;
}

export function getProductById(productId: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === productId);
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

export function getUserInteractions(userId: string): Interaction[] {
  ensureInitialized();
  const user = getUserByLegacyId(userId);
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
}): Interaction {
  ensureInitialized();

  const user =
    getUserByLegacyId(input.userId) ??
    upsertUser({
      name: String(input.userId),
      email: `${String(input.userId).toLowerCase().replace(/[^a-z0-9]+/g, '_')}@local.atelier`,
      legacyId: String(input.userId),
    } as any);
  const item = getItemByLegacyId(input.productId);
  if (!item) {
    throw new Error(`Product '${input.productId}' not found in database.`);
  }

  const created = dbCreateInteraction({
    userId: user.id,
    itemId: item.id,
    interactionType: input.interactionType,
    rating: null,
    source: input.source ?? 'catalog',
    createdAt: new Date().toISOString(),
  } as any);

  return mapInteractionRow(created);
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
  const user = getUserByLegacyId(userId);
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
}
