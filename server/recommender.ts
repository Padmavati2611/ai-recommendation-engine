import type {
  FeedbackItem,
  FeedResponse,
  Interaction,
  InteractionType,
  Product,
  RecommendationItem,
  RecommendationsResponse,
} from './types.ts';

const INTERACTION_WEIGHTS: Record<InteractionType, number> = {
  view: 1.0,
  click: 1.8,
  like: 3.2,
  rating: 3.0,
  add_to_cart: 4.0,
  purchase: 5.5,
};

const MAX_FEEDBACK_ADJUSTMENT = 0.05;

function getFeedbackAdjustmentMap(feedback: FeedbackItem[]): Map<string, number> {
  const totals = new Map<string, { helpful: number; notHelpful: number }>();
  for (const item of feedback) {
    const entry = totals.get(item.productId) ?? { helpful: 0, notHelpful: 0 };
    if (item.helpful) entry.helpful += 1;
    else entry.notHelpful += 1;
    totals.set(item.productId, entry);
  }

  const adjustments = new Map<string, number>();
  for (const [productId, entry] of totals.entries()) {
    const net = entry.helpful - entry.notHelpful;
    const confidence = Math.min(1, (entry.helpful + entry.notHelpful) / 3);
    const adjustment = Math.max(
      -MAX_FEEDBACK_ADJUSTMENT,
      Math.min(MAX_FEEDBACK_ADJUSTMENT, (net / Math.max(3, entry.helpful + entry.notHelpful)) * confidence),
    );
    adjustments.set(productId, Number(adjustment.toFixed(4)));
  }
  return adjustments;
}

function feedbackExplanation(adjustment: number): string {
  if (adjustment > 0) return ' Slightly boosted by helpful recommendation feedback.';
  if (adjustment < 0) return ' Slightly lowered by unhelpful recommendation feedback.';
  return '';
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2);
}

function buildTfIdfVectors(products: Product[]): Map<string, Map<string, number>> {
  const docTokens = new Map<string, string[]>();
  const docFreq = new Map<string, number>();

  for (const product of products) {
    const combined = `${product.name} ${product.name} ${product.category} ${product.description} ${product.tags.join(' ')} ${product.specs.join(' ')}`;
    const tokens = tokenize(combined);
    docTokens.set(product.id, tokens);

    const unique = new Set(tokens);
    for (const term of unique) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
    }
  }

  const totalDocs = products.length;
  const vectors = new Map<string, Map<string, number>>();

  for (const [productId, tokens] of docTokens.entries()) {
    const tf = new Map<string, number>();
    for (const term of tokens) {
      tf.set(term, (tf.get(term) ?? 0) + 1);
    }

    const tfidf = new Map<string, number>();
    const docLen = Math.max(tokens.length, 1);
    for (const [term, count] of tf.entries()) {
      const df = docFreq.get(term) ?? 1;
      const idf = Math.log((totalDocs + 1) / (df + 1)) + 1;
      tfidf.set(term, (count / docLen) * idf);
    }
    vectors.set(productId, tfidf);
  }

  return vectors;
}

function cosineSparse(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const val of a.values()) normA += val * val;
  for (const val of b.values()) normB += val * val;

  if (normA === 0 || normB === 0) return 0;

  for (const [key, valA] of a.entries()) {
    const valB = b.get(key);
    if (valB !== undefined) {
      dot += valA * valB;
    }
  }

  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function cosineDense(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function roundScore(val: number): number {
  return Number(Math.max(0, Math.min(1, val)).toFixed(4));
}

export class HybridRecommender {
  private products: Product[];
  private productById: Map<string, Product>;
  private tfidfVectors: Map<string, Map<string, number>>;
  private popularityCache = new WeakMap<Interaction[], Map<string, number>>();
  private userVectorCache = new WeakMap<
    Interaction[],
    Map<string, Map<string, number>>
  >();

  constructor(products: Product[]) {
    this.products = products;
    this.productById = new Map(products.map((product) => [product.id, product]));
    this.tfidfVectors = buildTfIdfVectors(products);
  }

  private getProductPopularityMap(interactions: Interaction[]): Map<string, number> {
    const cached = this.popularityCache.get(interactions);
    if (cached) return cached;

    const rawCounts = new Map<string, number>();
    for (const interaction of interactions) {
      const weight = INTERACTION_WEIGHTS[interaction.interactionType] ?? 1;
      rawCounts.set(
        interaction.productId,
        (rawCounts.get(interaction.productId) ?? 0) + weight,
      );
    }

    let maxDynamic = 1;
    for (const val of rawCounts.values()) {
      if (val > maxDynamic) maxDynamic = val;
    }

    const result = new Map<string, number>();
    for (const product of this.products) {
      const dynamicNorm = (rawCounts.get(product.id) ?? 0) / maxDynamic;
      const ratingNorm = (product.rating - 4.0) / 1.0;
      const combined = 0.55 * product.popularityScore + 0.25 * dynamicNorm + 0.2 * ratingNorm;
      result.set(product.id, roundScore(combined));
    }
    this.popularityCache.set(interactions, result);
    return result;
  }

  private getUserVectors(
    interactions: Interaction[],
  ): Map<string, Map<string, number>> {
    const cached = this.userVectorCache.get(interactions);
    if (cached) return cached;

    const userVectors = new Map<string, Map<string, number>>();
    for (const interaction of interactions) {
      let vec = userVectors.get(interaction.userId);
      if (!vec) {
        vec = new Map<string, number>();
        userVectors.set(interaction.userId, vec);
      }
      const w = INTERACTION_WEIGHTS[interaction.interactionType] ?? 1.0;
      vec.set(interaction.productId, (vec.get(interaction.productId) ?? 0) + w);
    }

    this.userVectorCache.set(interactions, userVectors);
    return userVectors;
  }

  public getPopularRecommendations(
    interactions: Interaction[],
    limit = 6,
    feedback: FeedbackItem[] = [],
  ): RecommendationItem[] {
    const popMap = this.getProductPopularityMap(interactions);
    const adjustments = getFeedbackAdjustmentMap(feedback);

    return [...this.products]
      .sort(
        (a, b) =>
          (popMap.get(b.id) ?? 0) + (adjustments.get(b.id) ?? 0) -
          ((popMap.get(a.id) ?? 0) + (adjustments.get(a.id) ?? 0)),
      )
      .slice(0, limit)
      .map((product) => {
        const pop = popMap.get(product.id) ?? product.popularityScore;
        const adjustment = adjustments.get(product.id) ?? 0;
        const score = roundScore(Math.max(0, Math.min(1, pop + adjustment)));
        return {
          product,
          score,
          explanation: `Top-rated in ${product.category} (${product.rating.toFixed(1)}★ from ${product.reviewCount} reviews).${feedbackExplanation(adjustment)}`,
          strategy: 'cold_start',
          breakdown: {
            contentScore: 0,
            semanticScore: 0,
            collaborativeScore: 0,
            popularityScore: roundScore(pop),
            feedbackAdjustment: roundScore(adjustment),
            finalScore: score,
          },
        };
      });
  }

  public getSimilarProducts(
    targetProductId: string,
    interactions: Interaction[],
    limit = 4,
    feedback: FeedbackItem[] = [],
  ): RecommendationItem[] {
    const target = this.productById.get(targetProductId);
    if (!target) return [];

    const targetTfIdf = this.tfidfVectors.get(target.id) ?? new Map<string, number>();
    const popMap = this.getProductPopularityMap(interactions);
    const adjustments = getFeedbackAdjustmentMap(feedback);

    return this.products
      .filter((candidate) => candidate.id !== target.id)
      .map((candidate) => {
        const candTfIdf = this.tfidfVectors.get(candidate.id) ?? new Map<string, number>();
        const contentScore = cosineSparse(targetTfIdf, candTfIdf);
        const semanticScore = cosineDense(target.semanticVector, candidate.semanticVector);
        const popularityScore = popMap.get(candidate.id) ?? candidate.popularityScore;
        const adjustment = adjustments.get(candidate.id) ?? 0;
        const rawFinal = 0.45 * contentScore + 0.45 * semanticScore + 0.1 * popularityScore;
        const finalScore = roundScore(Math.max(0, Math.min(1, rawFinal + adjustment)));

        const sameCategory = candidate.category === target.category;
        const explanation = `${sameCategory
          ? `Similar ${candidate.category} craftsmanship and design specs to ${target.name}.`
          : `Shares minimalist materials and semantic utility with ${target.name}.`}${feedbackExplanation(adjustment)}`;

        return {
          product: candidate,
          score: finalScore,
          explanation,
          strategy: 'similar' as const,
          breakdown: {
            contentScore: roundScore(contentScore),
            semanticScore: roundScore(semanticScore),
            collaborativeScore: 0,
            popularityScore: roundScore(popularityScore),
            feedbackAdjustment: roundScore(adjustment),
            finalScore,
          },
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  public recommendForUser(
    userId: string,
    allInteractions: Interaction[],
    limit = 6,
    excludeInteracted = false,
    feedback: FeedbackItem[] = [],
  ): Omit<RecommendationsResponse, 'cacheHit'> {
    const userInteractions = allInteractions
      .filter((i) => i.userId === userId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const popMap = this.getProductPopularityMap(allInteractions);
    const adjustments = getFeedbackAdjustmentMap(feedback);

    // Cold-start fallback for new users with 0 interactions
    if (userInteractions.length === 0) {
      const popular = this.getPopularRecommendations(allInteractions, limit, feedback);
      return {
        userId,
        isNewUser: true,
        algorithm: feedback.length > 0
          ? 'Popularity & Rating Cold-Start Fallback + Feedback Signal'
          : 'Popularity & Rating Cold-Start Fallback',
        formulaDescription: feedback.length > 0
          ? 'Score = 0.55 × Baseline Popularity + 0.25 × Live Engagement + 0.20 × Rating, then a feedback adjustment capped at ±0.05'
          : 'Score = 0.55 × Baseline Popularity + 0.25 × Live Engagement + 0.20 × Rating',
        recommendations: popular,
      };
    }

    // Build user TF-IDF preference vector & dense semantic preference vector
    const userTfIdf = new Map<string, number>();
    const dim = this.products[0]?.semanticVector.length ?? 10;
    const userSemantic = new Array<number>(dim).fill(0);
    const categoryAffinity = new Map<string, number>();

    let totalWeight = 0;

    userInteractions.forEach((interaction, index) => {
      const product = this.productById.get(interaction.productId);
      if (!product) return;

      const recencyDecay = Math.pow(0.92, index);
      const weight = (INTERACTION_WEIGHTS[interaction.interactionType] ?? 1.0) * recencyDecay;
      totalWeight += weight;

      categoryAffinity.set(
        product.category,
        (categoryAffinity.get(product.category) ?? 0) + weight,
      );

      const pTfIdf = this.tfidfVectors.get(product.id);
      if (pTfIdf) {
        for (const [term, val] of pTfIdf.entries()) {
          userTfIdf.set(term, (userTfIdf.get(term) ?? 0) + val * weight);
        }
      }

      for (let d = 0; d < dim; d += 1) {
        userSemantic[d] += (product.semanticVector[d] ?? 0) * weight;
      }
    });

    if (totalWeight > 0) {
      for (let d = 0; d < dim; d += 1) {
        userSemantic[d] /= totalWeight;
      }
    }

    // Build User-Item Collaborative Filtering matrix across other users
    const userVectors = this.getUserVectors(allInteractions);
    const targetVec = userVectors.get(userId) ?? new Map<string, number>();
    const peerSimilarities = new Map<string, number>();
    for (const [otherUserId, otherVec] of userVectors.entries()) {
      if (otherUserId === userId) continue;
      const sim = cosineSparse(targetVec, otherVec);
      if (sim > 0) {
        peerSimilarities.set(otherUserId, sim);
      }
    }

    // Strongest recent anchor product for personalized explanation
    const latestInteraction = userInteractions[0];
    const latestProduct = latestInteraction
      ? this.productById.get(latestInteraction.productId)
      : undefined;

    const topCategoryEntry = [...categoryAffinity.entries()].sort((a, b) => b[1] - a[1])[0];
    const topCategory = topCategoryEntry?.[0];

    const interactedIds = new Set(userInteractions.map((i) => i.productId));
    const purchasedIds = new Set(
      userInteractions
        .filter((i) => i.interactionType === 'purchase')
        .map((i) => i.productId),
    );

    const scored: RecommendationItem[] = this.products
      .filter((product) => (excludeInteracted ? !interactedIds.has(product.id) : true))
      .map((product) => {
        const pTfIdf = this.tfidfVectors.get(product.id) ?? new Map<string, number>();
        const contentScore = cosineSparse(userTfIdf, pTfIdf);
        const semanticScore = cosineDense(userSemantic, product.semanticVector);

        // Collaborative score: similarity-weighted peer ratings
        let collabNumerator = 0;
        let collabDenominator = 0;
        for (const [peerId, peerSim] of peerSimilarities.entries()) {
          const peerVec = userVectors.get(peerId)!;
          const peerRating = peerVec.get(product.id) ?? 0;
          if (peerRating > 0) {
            collabNumerator += peerSim * Math.min(peerRating / 5.5, 1);
          }
          collabDenominator += peerSim;
        }
        const collaborativeScore =
          collabDenominator > 0 ? Math.min(collabNumerator / collabDenominator, 1) : 0;

        const popularityScore = popMap.get(product.id) ?? product.popularityScore;

        // Slightly down-weight already-purchased items so discovery favors fresh products
        const discoveryPenalty = purchasedIds.has(product.id) ? 0.65 : 1.0;

        const adjustment = adjustments.get(product.id) ?? 0;
        const rawFinal =
          (0.35 * contentScore +
            0.3 * semanticScore +
            0.25 * collaborativeScore +
            0.1 * popularityScore) *
            discoveryPenalty +
          adjustment;

        const finalScore = roundScore(Math.max(0, Math.min(1, rawFinal)));

        // Find the most similar item the user interacted with for transparent explanation
        let bestAnchor: Product | undefined = latestProduct;
        let bestAnchorSim = -1;
        for (const int of userInteractions) {
          if (int.productId === product.id) continue;
          const anchor = this.productById.get(int.productId);
          if (!anchor) continue;
          const sim = cosineDense(anchor.semanticVector, product.semanticVector);
          if (sim > bestAnchorSim) {
            bestAnchorSim = sim;
            bestAnchor = anchor;
          }
        }

        let explanation = '';
        if (collaborativeScore >= 0.35 && collaborativeScore >= contentScore * 0.7) {
          explanation = 'Popular among users with similar taste and browsing patterns.';
        } else if (bestAnchor && bestAnchor.id !== product.id && bestAnchorSim >= 0.6) {
          const verb =
            userInteractions.find((i) => i.productId === bestAnchor!.id)?.interactionType === 'like'
              ? 'liked'
              : 'viewed';
          explanation = `Recommended because you ${verb} ${bestAnchor.name}.`;
        } else if (topCategory && product.category === topCategory) {
          explanation = `Recommended because you explored ${topCategory} essentials.`;
        } else {
          explanation = `Matches your semantic preference profile (${Math.round(semanticScore * 100)}% vector match).`;
        }
        explanation = `${explanation}${feedbackExplanation(adjustment)}`;

        return {
          product,
          score: finalScore,
          explanation,
          strategy: 'hybrid' as const,
          breakdown: {
            contentScore: roundScore(contentScore),
            semanticScore: roundScore(semanticScore),
            collaborativeScore: roundScore(collaborativeScore),
            popularityScore: roundScore(popularityScore),
            feedbackAdjustment: roundScore(adjustment),
            finalScore,
          },
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return {
      userId,
      isNewUser: false,
      algorithm: feedback.length > 0
        ? 'Hybrid AI Engine (TF-IDF + Semantic Vector + Collaborative + Popularity + Feedback)'
        : 'Hybrid AI Engine (TF-IDF + Semantic Vector + Collaborative + Popularity)',
      formulaDescription: feedback.length > 0
        ? 'Score = 0.35 × Content TF-IDF + 0.30 × Semantic Cosine + 0.25 × Collaborative + 0.10 × Popularity, plus a feedback adjustment capped at ±0.05'
        : 'Score = 0.35 × Content TF-IDF + 0.30 × Semantic Cosine + 0.25 × Collaborative + 0.10 × Popularity',
      recommendations: scored,
    };
  }

  public buildFeed(
    userId: string,
    allInteractions: Interaction[],
    feedback: FeedbackItem[] = [],
  ): FeedResponse {
    const recResult = this.recommendForUser(userId, allInteractions, 4, false, feedback);
    const popular = this.getPopularRecommendations(allInteractions, 4, feedback);

    const userHistory = allInteractions
      .filter((i) => i.userId === userId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const seenIds = new Set<string>();
    const recentlyViewed: Product[] = [];
    for (const item of userHistory) {
      if (seenIds.has(item.productId)) continue;
      const prod = this.productById.get(item.productId);
      if (prod) {
        seenIds.add(item.productId);
        recentlyViewed.push(prod);
      }
      if (recentlyViewed.length >= 4) break;
    }

    const anchorProduct = recentlyViewed[0] ?? popular[0]?.product ?? null;
    const similarItems = anchorProduct
      ? this.getSimilarProducts(anchorProduct.id, allInteractions, 3, feedback)
      : [];

    return {
      userId,
      isNewUser: recResult.isNewUser,
      recommended: recResult.recommendations,
      popular,
      recentlyViewed,
      similarToLatest: {
        anchorProduct,
        items: similarItems,
      },
    };
  }
}
