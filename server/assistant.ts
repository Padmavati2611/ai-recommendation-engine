import { GoogleGenAI } from '@google/genai';
import { HybridRecommender } from './recommender.ts';
import {
  getAllInteractions,
  getAllProducts,
  getUserInteractions,
  getUserPersonas,
} from './storage.ts';
import {
  AssistantChatMessage,
  AssistantFilters,
  AssistantProduct,
  AssistantResponse,
  Interaction,
  Product,
} from './types.ts';

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'best',
  'can',
  'could',
  'find',
  'for',
  'from',
  'get',
  'give',
  'good',
  'have',
  'help',
  'how',
  'i',
  'in',
  'is',
  'it',
  'me',
  'my',
  'need',
  'of',
  'on',
  'or',
  'please',
  'product',
  'products',
  'recommend',
  'recommendation',
  'recommendations',
  'show',
  'something',
  'that',
  'the',
  'these',
  'this',
  'to',
  'want',
  'what',
  'with',
  'would',
  'you',
  'your',
]);

const SYNONYMS: Record<string, string[]> = {
  laptop: ['workspace', 'keyboard', 'mouse', 'backpack', 'desk'],
  computer: ['workspace', 'keyboard', 'mouse', 'desk'],
  student: ['workspace', 'carry', 'ergonomic', 'commuter', 'minimalist'],
  affordable: ['ergonomic', 'tumbler', 'mouse', 'commuter'],
  skincare: ['wellness', 'home', 'purifier', 'ceramic'],
  oily: ['wellness', 'purifier', 'air'],
  beauty: ['wellness', 'home', 'ceramic'],
  gift: ['minimalist', 'craft', 'premium', 'walnut'],
  quiet: ['quiet', 'noise', 'purifier', 'studio'],
};

const CATEGORY_PATTERNS: Array<{ category: Product['category']; pattern: RegExp }> = [
  {
    category: 'Audio',
    pattern:
      /\b(headphones?|headset|speaker|turntable|vinyl|record player|audio|sound|music|noise.?cancelling|hi.?fi)\b/i,
  },
  {
    category: 'Workspace',
    pattern:
      /\b(keyboard|mouse|desk|monitor|workspace|work station|productivity|office|laptop|computer)\b/i,
  },
  {
    category: 'Home & Living',
    pattern:
      /\b(lamp|lighting|kettle|coffee|purifier|home|kitchen|brass|ceramic|air quality|living|wellness)\b/i,
  },
  {
    category: 'Carry & Travel',
    pattern: /\b(backpack|bag|watch|tumbler|travel|commuter|carry|flask)\b/i,
  },
];

const UNSUPPORTED_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  {
    label: 'skincare',
    pattern: /\b(skincare|skin care|oily skin|serum|moisturizer|sunscreen|cosmetics|makeup|beauty)\b/i,
  },
  {
    label: 'laptops and phones',
    pattern: /\b(laptop|notebook pc|smartphone|mobile phone|tablet|television|tv)\b/i,
  },
];

const RESULT_LIMIT = 4;
const AI_TIMEOUT_MS = 8000;

function toAssistantProduct(product: Product): AssistantProduct {
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    price: product.price,
    rating: product.rating,
    reviewCount: product.reviewCount,
    description: product.description,
    image: product.image,
    stockStatus: product.stockStatus,
  };
}

function parseAmount(value: string, unit?: string): number {
  const amount = Number(value.replace(/,/g, ''));
  if (!Number.isFinite(amount)) return 0;
  const suffix = (unit ?? '').toLowerCase();
  if (suffix === 'k' || suffix === 'thousand') return amount * 1000;
  if (suffix === 'lakh' || suffix === 'lac') return amount * 100000;
  if (suffix === 'cr' || suffix === 'crore') return amount * 10000000;
  return amount;
}

function inferBudget(text: string): { maxPrice?: number; minPrice?: number } {
  const result: { maxPrice?: number; minPrice?: number } = {};
  const upperPattern = /\b(five|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\s+thousand\b/gi;
  const wordValues: Record<string, number> = {
    five: 5000,
    ten: 10000,
    twenty: 20000,
    thirty: 30000,
    forty: 40000,
    fifty: 50000,
    sixty: 60000,
    seventy: 70000,
    eighty: 80000,
    ninety: 90000,
  };

  for (const match of text.matchAll(upperPattern)) {
    const before = text.slice(Math.max(0, match.index - 28), match.index);
    const amount = wordValues[match[1].toLowerCase()] ?? 0;
    if (/\b(under|below|less than|up ?to|within|budget|max|around|cheaper than)\b/i.test(before)) {
      result.maxPrice = amount;
    } else if (/\b(above|over|more than|at least|starting at|min)\b/i.test(before)) {
      result.minPrice = amount;
    }
  }

  const amountPattern = /(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|lac|cr|crore)?/gi;
  for (const match of text.matchAll(amountPattern)) {
    const before = text.slice(Math.max(0, match.index - 28), match.index);
    const amount = parseAmount(match[1], match[2]);
    if (amount <= 0) continue;
    if (/\b(under|below|less than|up ?to|within|budget(?: of)?|max(?:imum)?|around|cheaper than)\b/i.test(before)) {
      result.maxPrice = amount;
    } else if (/\b(above|over|more than|at least|starting at|min(?:imum)?)\b/i.test(before)) {
      result.minPrice = amount;
    }
  }

  return result;
}

function inferFilters(message: string): AssistantFilters {
  const text = message.toLowerCase();
  const budget = inferBudget(text);
  const categories: Product['category'][] = [];

  for (const { category, pattern } of CATEGORY_PATTERNS) {
    if (pattern.test(text) && !categories.includes(category)) {
      categories.push(category);
    }
  }

  const studentFocus = /\b(student|students|college|school|study|studying)\b/i.test(text);
  if (studentFocus && categories.length === 0) {
    categories.push('Workspace', 'Carry & Travel');
  }

  const unsupportedDomain = UNSUPPORTED_PATTERNS.find((item) => item.pattern.test(text))?.label;
  if (unsupportedDomain === 'skincare' && !categories.includes('Home & Living')) {
    categories.push('Home & Living');
  }

  const minRating = /\b(good rating|good ratings|highly rated|top rated|best rated|well reviewed|high rating)\b/i.test(
    text,
  )
    ? 4.7
    : undefined;

  let intent: AssistantFilters['intent'] = 'recommend';
  if (/\b(compare|comparison|versus|vs\b|difference between|which is better|pros and cons)\b/i.test(text)) {
    intent = 'compare';
  } else if (
    /\b(based on my interests|based on my history|my interests|my taste|for me|personali[sz]ed|what i like|you know me)\b/i.test(
      text,
    )
  ) {
    intent = 'interests';
  } else if (/^\s*(hi|hey|hello|good morning|good evening|thanks|thank you|help)\b[?!.]*\s*$/i.test(text)) {
    intent = 'general';
  }

  const rawTokens = text
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token) && !/^\d/.test(token));

  const keywords = new Set<string>(rawTokens);
  for (const token of rawTokens) {
    for (const synonym of SYNONYMS[token] ?? []) {
      keywords.add(synonym);
    }
  }
  if (studentFocus) {
    for (const synonym of SYNONYMS.student) keywords.add(synonym);
  }

  return {
    intent,
    maxPrice:
      studentFocus && budget.maxPrice === undefined && budget.minPrice === undefined
        ? 20000
        : budget.maxPrice,
    minPrice: budget.minPrice,
    categories,
    minRating,
    studentFocus,
    unsupportedDomain,
    keywords: [...keywords],
  };
}

function matchesFilters(product: Product, filters: AssistantFilters): boolean {
  if (filters.maxPrice !== undefined && product.price > filters.maxPrice) return false;
  if (filters.minPrice !== undefined && product.price < filters.minPrice) return false;
  if (filters.minRating !== undefined && product.rating < filters.minRating) return false;
  if (filters.categories.length > 0 && !filters.categories.includes(product.category)) return false;
  return true;
}

function keywordScore(product: Product, keywords: string[]): number {
  const text = `${product.name} ${product.category} ${product.description} ${product.tags.join(' ')} ${product.specs.join(' ')}`.toLowerCase();
  let hits = 0;
  for (const keyword of keywords) {
    if (text.includes(keyword)) hits += 1;
  }
  return Math.min(1, hits / Math.max(2, Math.min(keywords.length, 4)));
}

function rankProducts(
  filters: AssistantFilters,
  products: Product[],
  interactions: Interaction[],
  userId: string,
  recommender: HybridRecommender,
  limit = RESULT_LIMIT,
): AssistantProduct[] {
  const personalized = filters.intent === 'interests' || filters.intent === 'compare';
  const base = personalized
    ? recommender.recommendForUser(userId, interactions, products.length).recommendations
    : recommender.getPopularRecommendations(interactions, products.length);
  const baseScores = new Map(base.map((item) => [item.product.id, item.score]));
  const maxCatalogPrice = Math.max(...products.map((product) => product.price), 1);

  return products
    .filter((product) => matchesFilters(product, filters))
    .map((product) => {
      const popularity = baseScores.get(product.id) ?? product.popularityScore;
      const keywords = keywordScore(product, filters.keywords);
      let score = filters.keywords.length > 0 ? 0.55 * keywords + 0.45 * popularity : popularity;
      if (filters.maxPrice !== undefined || filters.studentFocus) {
        score += 0.08 * (1 - product.price / maxCatalogPrice);
      }
      if (filters.minRating !== undefined) {
        score += 0.06 * (product.rating / 5);
      }
      return { product, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => toAssistantProduct(item.product));
}

function referencedProducts(text: string, products: Product[]): Product[] {
  const lower = text.toLowerCase();
  return products.filter((product) => {
    if (lower.includes(product.name.toLowerCase())) return true;
    const tokens = product.name
      .toLowerCase()
      .split(/\s+/)
      .filter((token) => token.length > 3 && !STOP_WORDS.has(token));
    return tokens.filter((token) => lower.includes(token)).length >= 2;
  });
}

function buildComparison(products: AssistantProduct[]): string {
  if (products.length < 2) return '';
  const parts = products.map((product) => {
    const specs = product.description.split('.')[0];
    return `${product.name} at ${formatPrice(product.price)} with a ${product.rating.toFixed(1)} star rating in ${product.category} — ${specs}`;
  });
  return `Here's a quick comparison: ${parts.join('; ')}. Choose based on the features above, and I can add either one to your cart or wishlist.`;
}

function formatPrice(price: number): string {
  return `₹${price.toLocaleString('en-IN')}`;
}

function buildFallbackReply(
  filters: AssistantFilters,
  results: AssistantProduct[],
  interactions: Interaction[],
): string {
  if (filters.intent === 'general') {
    return "Hi! I can search the catalog by budget or category, find highly rated picks, compare products, and suggest items based on your recent activity. What are you looking for today?";
  }

  if (filters.intent === 'compare') {
    if (results.length >= 2) return buildComparison(results);
    if (results.length === 1) {
      return `${results[0].name} is ${formatPrice(results[0].price)} with a ${results[0].rating.toFixed(1)} star rating. Name another product from the catalog and I'll compare them side by side.`;
    }
    return 'I could not find those products in the catalog. Try naming two products, or ask me to compare my top recommendations.';
  }

  if (filters.unsupportedDomain) {
    return results.length > 0
      ? `This catalog doesn't carry ${filters.unsupportedDomain}, so I won't invent any. These are real alternatives currently available:`
      : `This catalog doesn't carry ${filters.unsupportedDomain} yet, and I won't recommend items that aren't in the database.`;
  }

  if (results.length === 0) {
    if (filters.maxPrice !== undefined) {
      return `No catalog products match a budget under ${formatPrice(filters.maxPrice)}${
        filters.categories.length > 0 ? ` in ${filters.categories.join(' or ')}` : ''
      }. Try a higher budget or another category.`;
    }
    return 'I could not find a catalog match for that request. Try a category like Audio, Workspace, Home & Living, or Carry & Travel.';
  }

  const qualifiers: string[] = [];
  if (filters.maxPrice !== undefined) qualifiers.push(`under ${formatPrice(filters.maxPrice)}`);
  if (filters.categories.length > 0) qualifiers.push(filters.categories.join(' or '));
  if (filters.minRating !== undefined) qualifiers.push('highly rated');
  if (filters.studentFocus) qualifiers.push('practical student picks');

  if (filters.intent === 'interests') {
    if (interactions.length === 0) {
      return `You have no browsing history yet, so I used popular and top-rated picks${qualifiers.length > 0 ? ` (${qualifiers.join(', ')})` : ''}. Like or view any item to personalize these suggestions.`;
    }
    return `Based on your recent activity, these picks best match your interests${qualifiers.length > 0 ? ` (${qualifiers.join(', ')})` : ''}:`;
  }

  return `Here are ${results.length} catalog matches${qualifiers.length > 0 ? ` ${qualifiers.join(', ')}` : ''} — all available to view, add to cart, or save to your wishlist:`;
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('AI request timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function getApiKey(): string | null {
  const key = (
    process.env.GEMINI_API_KEY ??
    process.env.GOOGLE_API_KEY ??
    process.env.GOOGLE_GEMINI_API_KEY ??
    ''
  ).trim();
  if (!key || /^(my_|your_|placeholder|changeme)/i.test(key)) return null;
  return key;
}

function buildPrompt(
  message: string,
  history: AssistantChatMessage[],
  filters: AssistantFilters,
  products: Product[],
  interactions: Interaction[],
  userId: string,
): string {
  const catalog = products
    .map(
      (product) =>
        `${product.id} | ${product.name} | ${product.category} | INR ${product.price} | ${product.rating} stars | tags: ${product.tags.join(', ')} | specs: ${product.specs.join(', ')}`,
    )
    .join('\n');

  const persona = getUserPersonas().find((user) => user.id === userId);
  const recentActivity = interactions
    .filter((interaction) => interaction.userId === userId)
    .slice(-6)
    .map((interaction) => {
      const product = products.find((item) => item.id === interaction.productId);
      return product ? `${interaction.interactionType}: ${product.name}` : null;
    })
    .filter((item): item is string => item !== null)
    .join(', ');

  const constraints = [
    filters.maxPrice !== undefined ? `Only products under INR ${filters.maxPrice}` : null,
    filters.minPrice !== undefined ? `Only products above INR ${filters.minPrice}` : null,
    filters.categories.length > 0 ? `Only categories: ${filters.categories.join(', ')}` : null,
    filters.minRating !== undefined ? `Only products rated ${filters.minRating}+` : null,
    filters.unsupportedDomain
      ? `The user asked for ${filters.unsupportedDomain}, which is NOT in the catalog. Say so honestly and offer the closest real alternatives.`
      : null,
  ]
    .filter((item): item is string => item !== null)
    .join('; ');

  const conversation = history
    .slice(-6)
    .map((item) => `${item.role}: ${item.content}`)
    .join('\n');

  return `You are the AI Shopping Assistant for Atelier Curated, a curated e-commerce store. Use only products in this catalog. Never invent a product, price, category, or rating. If the request cannot be satisfied, say so plainly and suggest the closest real products. Keep the reply under 70 words, warm, and specific. Do not use markdown.

CATALOG (id | name | category | price | rating | tags | specs):
${catalog}

CONSTRAINTS: ${constraints || 'none'}
SHOPPER PROFILE: ${persona?.description ?? 'No profile details'}
RECENT ACTIVITY: ${recentActivity || 'none'}
CONVERSATION:
${conversation || 'none'}

USER REQUEST: ${message}

Return ONLY strict JSON in this shape:
{"reply":"your answer","productIds":["catalog-id-1","catalog-id-2"]}
Use at most ${RESULT_LIMIT} productIds, all copied exactly from the catalog above. Use an empty array for greetings or general questions.`;
}

async function callGemini(
  message: string,
  history: AssistantChatMessage[],
  filters: AssistantFilters,
  products: Product[],
  interactions: Interaction[],
  apiKey: string,
  userId: string,
): Promise<AssistantResponse | null> {
  const model = process.env.ASSISTANT_MODEL?.trim() || 'gemini-2.5-flash';
  const response = await withTimeout(
    new GoogleGenAI({ apiKey }).models.generateContent({
      model,
      contents: buildPrompt(message, history, filters, products, interactions, userId),
      config: {
        responseMimeType: 'application/json',
        temperature: 0.4,
        maxOutputTokens: 400,
      },
    }),
    AI_TIMEOUT_MS,
  );

  const parsed = parseJsonObject(response.text ?? '');
  if (!parsed || typeof parsed.reply !== 'string' || !parsed.reply.trim()) return null;

  const productIds = Array.isArray(parsed.productIds)
    ? parsed.productIds
        .filter((id): id is string => typeof id === 'string')
        .slice(0, RESULT_LIMIT)
    : [];

  const byId = new Map(products.map((product) => [product.id, product]));
  const selected: AssistantProduct[] = [];
  for (const id of productIds) {
    const product = byId.get(id);
    if (product && matchesFilters(product, filters) && !selected.some((item) => item.id === id)) {
      selected.push(toAssistantProduct(product));
    }
  }

  const needsProducts = filters.intent === 'recommend' || filters.intent === 'compare' || filters.intent === 'interests';
  if (needsProducts && selected.length === 0) return null;

  return {
    reply: parsed.reply.trim().slice(0, 800),
    products: selected,
    mode: 'ai',
    filters: {
      maxPrice: filters.maxPrice,
      minPrice: filters.minPrice,
      categories: filters.categories,
      minRating: filters.minRating,
    },
  };
}

export async function handleAssistantMessage(input: {
  message: string;
  userId: string;
  history: AssistantChatMessage[];
}): Promise<AssistantResponse> {
  const message = input.message.trim().slice(0, 1000);
  const userId = input.userId.trim() || 'guest_new_user';
  const products = getAllProducts();
  const interactions = getUserInteractions(userId);
  const allInteractions = getAllInteractions();
  const recommender = new HybridRecommender(products);
  const filters = inferFilters(message);

  const results = filters.intent === 'general'
    ? []
    : filters.intent === 'compare'
    ? (() => {
        const names = [...input.history.map((item) => item.content), message].join(' ');
        const referenced = referencedProducts(names, products).filter((product) =>
          matchesFilters(product, filters),
        );
        return (referenced.length >= 2
          ? referenced
          : products.filter((product) => matchesFilters(product, filters))
        )
          .slice(0, RESULT_LIMIT)
          .map(toAssistantProduct);
      })()
    : rankProducts(filters, products, allInteractions, userId, recommender);

  const baseResponse: AssistantResponse = {
    reply: buildFallbackReply(filters, results, interactions),
    products: results,
    mode: 'catalog',
    filters: {
      maxPrice: filters.maxPrice,
      minPrice: filters.minPrice,
      categories: filters.categories,
      minRating: filters.minRating,
    },
  };

  const apiKey = getApiKey();
  if (!apiKey || filters.intent === 'general') return baseResponse;

  try {
    const aiResponse = await callGemini(
      message,
      input.history,
      filters,
      products,
      allInteractions,
      apiKey,
      userId,
    );
    if (aiResponse) return aiResponse;
    return {
      ...baseResponse,
      notice: 'The AI service returned an unusable response, so I used the catalog recommendation engine instead.',
    };
  } catch (error) {
    console.error('Shopping assistant AI error:', error instanceof Error ? error.message : 'unknown error');
    return {
      ...baseResponse,
      notice: 'AI is temporarily unavailable, so I used the catalog recommendation engine instead.',
    };
  }
}
