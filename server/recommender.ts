import {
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
  private tfidfVectors: Map<string, Map<string, number>>;

  constructor(products: Product[]) {
    this.products = products;
    this.tfidfVectors = buildTfIdfVectors(products);
  }

  private getProductPopularityMap(interactions: Interaction[]): Map<string, number> {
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
    return result;
  }

  public getPopularRecommendations(
    interactions: Interaction[],
    limit = 6,
  ): RecommendationItem[] {
    const popMap = this.getProductPopularityMap(interactions);

    return [...this.products]
      .sort((a, b) => (popMap.get(b.id) ?? 0) - (popMap.get(a.id) ?? 0))
      .slice(0, limit)
      .map((product) => {
        const pop = popMap.get(product.id) ?? product.popularityScore;
        return {
          product,
          score: roundScore(pop),
          explanation: `Top-rated in ${product.category} (${product.rating.toFixed(1)}★ from ${product.reviewCount} reviews).`,
          strategy: 'cold_start',
          breakdown: {
            contentScore: 0,
            semanticScore: 0,
            collaborativeScore: 0,
            popularityScore: roundScore(pop),
            finalScore: roundScore(pop),
          },
        };
      });
  }

  public getSimilarProducts(
    targetProductId: string,
    interactions: Interaction[],
    limit = 4,
  ): RecommendationItem[] {
    const target = this.products.find((p) => p.id === targetProductId);
    if (!target) return [];

    const targetTfIdf = this.tfidfVectors.get(target.id) ?? new Map<string, number>();
    const popMap = this.getProductPopularityMap(interactions);

    return this.products
      .filter((candidate) => candidate.id !== target.id)
      .map((candidate) => {
        const candTfIdf = this.tfidfVectors.get(candidate.id) ?? new Map<string, number>();
        const contentScore = cosineSparse(targetTfIdf, candTfIdf);
        const semanticScore = cosineDense(target.semanticVector, candidate.semanticVector);
        const popularityScore = popMap.get(candidate.id) ?? candidate.popularityScore;
        const finalScore = 0.45 * contentScore + 0.45 * semanticScore + 0.1 * popularityScore;

        const sameCategory = candidate.category === target.category;
        const explanation = sameCategory
          ? `Similar ${candidate.category} craftsmanship and design specs to ${target.name}.`
          : `Shares minimalist materials and semantic utility with ${target.name}.`;

        return {
          product: candidate,
          score: roundScore(finalScore),
          explanation,
          strategy: 'similar' as const,
          breakdown: {
            contentScore: roundScore(contentScore),
            semanticScore: roundScore(semanticScore),
            collaborativeScore: 0,
            popularityScore: roundScore(popularityScore),
            finalScore: roundScore(finalScore),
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
  ): Omit<RecommendationsResponse, 'cacheHit'> {
    const userInteractions = allInteractions
      .filter((i) => i.userId === userId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const popMap = this.getProductPopularityMap(allInteractions);

    // Cold-start fallback for new users with 0 interactions
    if (userInteractions.length === 0) {
      const popular = this.getPopularRecommendations(allInteractions, limit);
      return {
        userId,
        isNewUser: true,
        algorithm: 'Popularity & Rating Cold-Start Fallback',
        formulaDescription: 'Score = 0.55 × Baseline Popularity + 0.25 × Live Engagement + 0.20 × Rating',
        recommendations: popular,
      };
    }

    // Build user TF-IDF preference vector & dense semantic preference vector
    const userTfIdf = new Map<string, number>();
    const dim = this.products[0]?.semanticVector.length ?? 10;
    const userSemantic = new Array<number>(dim).fill(0);
    const productAffinityByUser = new Map<string, number>();
    const categoryAffinity = new Map<string, number>();

    let totalWeight = 0;

    userInteractions.forEach((interaction, index) => {
      const product = this.products.find((p) => p.id === interaction.productId);
      if (!product) return;

      const recencyDecay = Math.pow(0.92, index);
      const weight = (INTERACTION_WEIGHTS[interaction.interactionType] ?? 1.0) * recencyDecay;
      totalWeight += weight;

      productAffinityByUser.set(
        product.id,
        (productAffinityByUser.get(product.id) ?? 0) + weight,
      );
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
    const userVectors = new Map<string, Map<string, number>>();
    for (const interaction of allInteractions) {
      if (!userVectors.has(interaction.userId)) {
        userVectors.set(interaction.userId, new Map<string, number>());
      }
      const vec = userVectors.get(interaction.userId)!;
      const w = INTERACTION_WEIGHTS[interaction.interactionType] ?? 1.0;
      vec.set(interaction.productId, (vec.get(interaction.productId) ?? 0) + w);
    }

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
    const latestProduct = this.products.find((p) => p.id === latestInteraction?.productId);

    const topCategoryEntry = [...categoryAffinity.entries()].sort((a, b) => b[1] - a[1])[0];
    const topCategory = topCategoryEntry?.[0];

    const interactedIds = new Set(userInteractions.map((i) => i.productId));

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
        const alreadyPurchased = userInteractions.some(
          (i) => i.productId === product.id && i.interactionType === 'purchase',
        );
        const discoveryPenalty = alreadyPurchased ? 0.65 : 1.0;

        const rawFinal =
          (0.35 * contentScore +
            0.3 * semanticScore +
            0.25 * collaborativeScore +
            0.1 * popularityScore) *
          discoveryPenalty;

        const finalScore = roundScore(rawFinal);

        // Find the most similar item the user interacted with for transparent explanation
        let bestAnchor: Product | undefined = latestProduct;
        let bestAnchorSim = -1;
        for (const int of userInteractions) {
          if (int.productId === product.id) continue;
          const anchor = this.products.find((p) => p.id === int.productId);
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
            finalScore,
          },
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return {
      userId,
      isNewUser: false,
      algorithm: 'Hybrid AI Engine (TF-IDF + Semantic Vector + Collaborative + Popularity)',
      formulaDescription:
        'Score = 0.35 × Content TF-IDF + 0.30 × Semantic Cosine + 0.25 × Collaborative + 0.10 × Popularity',
      recommendations: scored,
    };
  }

  public buildFeed(userId: string, allInteractions: Interaction[]): FeedResponse {
    const recResult = this.recommendForUser(userId, allInteractions, 4);
    const popular = this.getPopularRecommendations(allInteractions, 4);

    const userHistory = allInteractions
      .filter((i) => i.userId === userId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const seenIds = new Set<string>();
    const recentlyViewed: Product[] = [];
    for (const item of userHistory) {
      if (seenIds.has(item.productId)) continue;
      const prod = this.products.find((p) => p.id === item.productId);
      if (prod) {
        seenIds.add(item.productId);
        recentlyViewed.push(prod);
      }
      if (recentlyViewed.length >= 4) break;
    }

    const anchorProduct = recentlyViewed[0] ?? popular[0]?.product ?? null;
    const similarItems = anchorProduct
      ? this.getSimilarProducts(anchorProduct.id, allInteractions, 3)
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
