import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'recommendations.db');
const SCHEMA_PATH = path.resolve(__dirname, 'schema.sql');

let db = null;

function resolveDatabasePath() {
  const envPath = process.env.DATABASE_PATH?.trim();
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (envPath) return path.resolve(process.cwd(), envPath);

  if (databaseUrl) {
    if (databaseUrl.startsWith('sqlite:///')) {
      const raw = databaseUrl.replace('sqlite:///', '');
      if (/^[A-Za-z]:[\\/]/.test(raw) || raw.startsWith('/')) return path.resolve(raw);
      return path.resolve(process.cwd(), raw);
    }
    if (databaseUrl.startsWith('file:')) {
      return path.resolve(process.cwd(), databaseUrl.replace(/^file:/, ''));
    }
  }

  return DEFAULT_DB_PATH;
}

export function getDatabasePath() {
  return resolveDatabasePath();
}

export function getDb() {
  if (db) return db;

  const dbPath = resolveDatabasePath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  return db;
}

export function initializeDatabase() {
  const database = getDb();
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  database.exec(schema);
  return database;
}

export function closeDatabase() {
  if (db) {
    db.close();
    db = null;
  }
}

function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

export function createUser({ name, email, legacyId = null }) {
  const database = getDb();
  const normalizedEmail = normalizeEmail(email);
  if (!name || !normalizedEmail) {
    throw new Error('name and email are required');
  }

  const stmt = database.prepare(`
    INSERT INTO users (name, email, legacy_id)
    VALUES (?, ?, ?)
  `);
  const result = stmt.run(String(name).trim(), normalizedEmail, legacyId ? String(legacyId).trim() : null);
  return getUserById(Number(result.lastInsertRowid));
}

export function getUserById(id) {
  return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) ?? null;
}

export function getUserByEmail(email) {
  return getDb().prepare('SELECT * FROM users WHERE email = ?').get(normalizeEmail(email)) ?? null;
}

export function getUserByLegacyId(legacyId) {
  return getDb().prepare('SELECT * FROM users WHERE legacy_id = ?').get(String(legacyId)) ?? null;
}

export function getAllUsers() {
  return getDb().prepare('SELECT * FROM users ORDER BY id ASC').all();
}

export function upsertUser({ name, email, legacyId = null }) {
  const existingByLegacy = legacyId ? getUserByLegacyId(legacyId) : null;
  if (existingByLegacy) return existingByLegacy;

  const existingByEmail = getUserByEmail(email);
  if (existingByEmail) {
    if (legacyId && !existingByEmail.legacy_id) {
      getDb()
        .prepare('UPDATE users SET legacy_id = ?, name = COALESCE(?, name) WHERE id = ?')
        .run(String(legacyId).trim(), name ? String(name).trim() : null, existingByEmail.id);
      return getUserById(existingByEmail.id);
    }
    return existingByEmail;
  }

  return createUser({ name, email, legacyId });
}

export function createItem({
  name,
  category,
  description = '',
  legacyId = null,
  price = null,
  rating = null,
  image = null,
  stockStatus = null,
} = {}) {
  const database = getDb();
  if (!name || !category) throw new Error('name and category are required');

  const legacyIdVal = legacyId == null || legacyId === '' ? null : String(legacyId).trim();
  const priceVal = price == null || price === '' ? null : Number(price);
  const ratingVal = rating == null || rating === '' ? null : Number(rating);
  const imageVal = image == null || image === '' ? null : String(image);
  const stockStatusVal = stockStatus == null || stockStatus === '' ? null : String(stockStatus);

  const stmt = database.prepare(`
    INSERT INTO items (name, category, description, legacy_id, price, rating, image, stock_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    String(name).trim(),
    String(category).trim(),
    String(description ?? '').trim(),
    legacyIdVal,
    priceVal,
    ratingVal,
    imageVal,
    stockStatusVal,
  );
  return getItemById(Number(result.lastInsertRowid));
}

export function getItemById(id) {
  return getDb().prepare('SELECT * FROM items WHERE id = ?').get(id) ?? null;
}

export function getItemByLegacyId(legacyId) {
  return getDb().prepare('SELECT * FROM items WHERE legacy_id = ?').get(String(legacyId)) ?? null;
}

export function getAllItems() {
  return getDb().prepare('SELECT * FROM items ORDER BY id ASC').all();
}

export function updateItem(id, updates) {
  const database = getDb();
  const existing = getItemById(id);
  if (!existing) return null;

  const has = (key) => Object.prototype.hasOwnProperty.call(updates, key);
  const next = {
    name: has('name') ? updates.name : existing.name,
    category: has('category') ? updates.category : existing.category,
    description: has('description') ? updates.description : existing.description,
    price: has('price') ? updates.price : existing.price,
    rating: has('rating') ? updates.rating : existing.rating,
    image: has('image') ? updates.image : existing.image,
    stockStatus: has('stockStatus')
      ? updates.stockStatus
      : has('stock_status')
        ? updates.stock_status
        : existing.stock_status,
  };

  database
    .prepare(
      `
    UPDATE items
    SET name = ?, category = ?, description = ?, price = ?, rating = ?, image = ?, stock_status = ?
    WHERE id = ?
  `,
    )
    .run(
      String(next.name).trim(),
      String(next.category).trim(),
      String(next.description ?? '').trim(),
      next.price == null ? null : Number(next.price),
      next.rating == null ? null : Number(next.rating),
      next.image == null ? null : String(next.image),
      next.stockStatus == null ? null : String(next.stockStatus),
      id,
    );

  return getItemById(id);
}

export function deleteItem(id) {
  const result = getDb().prepare('DELETE FROM items WHERE id = ?').run(id);
  return result.changes > 0;
}

export function createInteraction({
  userId,
  itemId,
  interactionType,
  rating = null,
  source = 'catalog',
  createdAt = null,
} = {}) {
  const database = getDb();
  if (!userId || !itemId || !interactionType) {
    throw new Error('userId, itemId, and interactionType are required');
  }

  const ratingVal = rating == null || rating === '' ? null : Number(rating);
  const sourceVal = source == null || source === '' ? 'catalog' : String(source).trim();
  const createdAtVal = createdAt == null || createdAt === '' ? null : String(createdAt);

  const stmt = database.prepare(`
    INSERT INTO interactions (user_id, item_id, interaction_type, rating, source, created_at)
    VALUES (?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
  `);
  const result = stmt.run(
    Number(userId),
    Number(itemId),
    String(interactionType).trim(),
    ratingVal,
    sourceVal,
    createdAtVal,
  );
  return getInteractionById(Number(result.lastInsertRowid));
}

export function getInteractionById(id) {
  return (
    getDb()
      .prepare(
        `
    SELECT i.*, u.name AS user_name, u.email AS user_email, u.legacy_id AS user_legacy_id,
           it.name AS item_name, it.category AS item_category, it.legacy_id AS item_legacy_id
    FROM interactions i
    JOIN users u ON u.id = i.user_id
    JOIN items it ON it.id = i.item_id
    WHERE i.id = ?
  `,
      )
      .get(id) ?? null
  );
}

export function getAllInteractions() {
  return getDb()
    .prepare(
      `
    SELECT i.*, u.name AS user_name, u.email AS user_email, u.legacy_id AS user_legacy_id,
           it.name AS item_name, it.category AS item_category, it.legacy_id AS item_legacy_id
    FROM interactions i
    JOIN users u ON u.id = i.user_id
    JOIN items it ON it.id = i.item_id
    ORDER BY datetime(i.created_at) DESC, i.id DESC
  `,
    )
    .all();
}

export function getInteractionsByUserId(userId) {
  return getDb()
    .prepare(
      `
    SELECT i.*, u.name AS user_name, u.email AS user_email, u.legacy_id AS user_legacy_id,
           it.name AS item_name, it.category AS item_category, it.legacy_id AS item_legacy_id
    FROM interactions i
    JOIN users u ON u.id = i.user_id
    JOIN items it ON it.id = i.item_id
    WHERE i.user_id = ?
    ORDER BY datetime(i.created_at) DESC, i.id DESC
  `,
    )
    .all(Number(userId));
}

export function deleteInteractionsByUserId(userId) {
  const result = getDb().prepare('DELETE FROM interactions WHERE user_id = ?').run(Number(userId));
  return result.changes;
}

export function createRecommendationFeedback({
  userId,
  itemId,
  helpful,
  rating = null,
  comment = null,
  source = 'recommended',
  createdAt = null,
} = {}) {
  const database = getDb();
  if (!userId || !itemId || helpful == null) {
    throw new Error('userId, itemId, and helpful are required');
  }

  const ratingVal = rating == null || rating === '' ? null : Number(rating);
  const commentVal = comment == null || comment === '' ? null : String(comment).trim() || null;
  const sourceVal = source == null || source === '' ? 'recommended' : String(source).trim();
  const createdAtVal = createdAt == null || createdAt === '' ? null : String(createdAt);

  const result = database
    .prepare(
      `
    INSERT INTO recommendation_feedback (user_id, item_id, helpful, rating, comment, source, created_at)
    VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
  `,
    )
    .run(
      Number(userId),
      Number(itemId),
      helpful ? 1 : 0,
      ratingVal,
      commentVal,
      sourceVal,
      createdAtVal,
    );

  return getRecommendationFeedbackById(Number(result.lastInsertRowid));
}

export function getRecommendationFeedbackById(id) {
  return (
    getDb()
      .prepare(
        `
    SELECT f.*, u.name AS user_name, u.legacy_id AS user_legacy_id,
           it.name AS item_name, it.category AS item_category, it.legacy_id AS item_legacy_id
    FROM recommendation_feedback f
    JOIN users u ON u.id = f.user_id
    JOIN items it ON it.id = f.item_id
    WHERE f.id = ?
  `,
      )
      .get(id) ?? null
  );
}

export function getRecommendationFeedbackByUserAndItem(userId, itemId) {
  return (
    getDb()
      .prepare(
        `
    SELECT f.*, u.legacy_id AS user_legacy_id, it.legacy_id AS item_legacy_id
    FROM recommendation_feedback f
    JOIN users u ON u.id = f.user_id
    JOIN items it ON it.id = f.item_id
    WHERE f.user_id = ? AND f.item_id = ?
  `,
      )
      .get(Number(userId), Number(itemId)) ?? null
  );
}

export function getRecommendationFeedbackByUserId(userId) {
  return getDb()
    .prepare(
      `
    SELECT f.*, u.legacy_id AS user_legacy_id, it.legacy_id AS item_legacy_id
    FROM recommendation_feedback f
    JOIN users u ON u.id = f.user_id
    JOIN items it ON it.id = f.item_id
    WHERE f.user_id = ?
    ORDER BY datetime(f.created_at) DESC, f.id DESC
  `,
    )
    .all(Number(userId));
}

export function getAllRecommendationFeedback() {
  return getDb()
    .prepare(
      `
    SELECT f.*, u.legacy_id AS user_legacy_id, it.legacy_id AS item_legacy_id
    FROM recommendation_feedback f
    JOIN users u ON u.id = f.user_id
    JOIN items it ON it.id = f.item_id
    ORDER BY datetime(f.created_at) DESC, f.id DESC
  `,
    )
    .all();
}

export function getRecommendationFeedbackStats() {
  return getDb()
    .prepare(
      `
    SELECT it.legacy_id AS item_legacy_id, it.id AS item_id, it.name AS item_name,
           it.category AS item_category,
           COUNT(*) AS total,
           SUM(CASE WHEN f.helpful = 1 THEN 1 ELSE 0 END) AS helpful,
           SUM(CASE WHEN f.helpful = 0 THEN 1 ELSE 0 END) AS not_helpful,
           AVG(CASE WHEN f.rating IS NOT NULL THEN f.rating END) AS average_rating
    FROM recommendation_feedback f
    JOIN items it ON it.id = f.item_id
    GROUP BY it.id
    ORDER BY helpful DESC, total DESC, it.name ASC
  `,
    )
    .all();
}

export function deleteRecommendationFeedbackByUserAndItem(userId, itemId) {
  const result = getDb()
    .prepare('DELETE FROM recommendation_feedback WHERE user_id = ? AND item_id = ?')
    .run(Number(userId), Number(itemId));
  return result.changes;
}

export function deleteRecommendationFeedbackByUserId(userId) {
  const result = getDb()
    .prepare('DELETE FROM recommendation_feedback WHERE user_id = ?')
    .run(Number(userId));
  return result.changes;
}

export function getDbStats() {
  const database = getDb();
  const users = database.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const items = database.prepare('SELECT COUNT(*) AS count FROM items').get().count;
  const interactions = database.prepare('SELECT COUNT(*) AS count FROM interactions').get().count;
  return { users, items, interactions, path: resolveDatabasePath() };
}
