import fs from 'fs';
import path from 'path';
import { PRODUCTS, SEED_INTERACTIONS, USER_PERSONAS } from './data.ts';
import { Interaction, InteractionSource, InteractionType, Product, UserPersona } from './types.ts';

interface DatabaseState {
  interactions: Interaction[];
  recommendationRequests: number;
  recommendationImpressions: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');

function ensureDbInitialized(): DatabaseState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(DB_FILE)) {
    const initial: DatabaseState = {
      interactions: [...SEED_INTERACTIONS],
      recommendationRequests: 14,
      recommendationImpressions: 56,
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }

  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseState>;
    return {
      interactions: Array.isArray(parsed.interactions) ? parsed.interactions : [...SEED_INTERACTIONS],
      recommendationRequests:
        typeof parsed.recommendationRequests === 'number' ? parsed.recommendationRequests : 0,
      recommendationImpressions:
        typeof parsed.recommendationImpressions === 'number' ? parsed.recommendationImpressions : 0,
    };
  } catch {
    const fallback: DatabaseState = {
      interactions: [...SEED_INTERACTIONS],
      recommendationRequests: 14,
      recommendationImpressions: 56,
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(fallback, null, 2), 'utf-8');
    return fallback;
  }
}

let state: DatabaseState = ensureDbInitialized();

function persist(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(state, null, 2), 'utf-8');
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
  return state.interactions;
}

export function getUserInteractions(userId: string): Interaction[] {
  return state.interactions.filter((item) => item.userId === userId);
}

export function recordInteraction(input: {
  userId: string;
  productId: string;
  interactionType: InteractionType;
  source?: InteractionSource;
}): Interaction {
  const entry: Interaction = {
    id: `int-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    userId: input.userId.trim(),
    productId: input.productId.trim(),
    interactionType: input.interactionType,
    source: input.source ?? 'catalog',
    timestamp: new Date().toISOString(),
  };

  state.interactions.push(entry);
  persist();
  return entry;
}

export function incrementRecommendationMetrics(impressionCount: number): void {
  state.recommendationRequests += 1;
  state.recommendationImpressions += impressionCount;
  persist();
}

export function getRequestMetrics(): {
  recommendationRequests: number;
  recommendationImpressions: number;
} {
  return {
    recommendationRequests: state.recommendationRequests,
    recommendationImpressions: state.recommendationImpressions,
  };
}

export function resetUserInteractions(userId: string): void {
  state.interactions = state.interactions.filter((item) => item.userId !== userId);
  persist();
}
