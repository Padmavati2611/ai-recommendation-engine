import { recommendationCache } from './cache.ts';
import { HybridRecommender } from './recommender.ts';
import {
  getAllInteractions,
  getAllProducts,
  getRequestMetrics,
  getUserPersonas,
} from './storage.ts';
import type { AnalyticsSummary, CategoryMetric, Interaction, InteractionType } from './types.ts';

export function computeAnalyticsSummary(k = 4): AnalyticsSummary {
  const products = getAllProducts();
  const interactions = getAllInteractions();
  const personas = getUserPersonas();
  const recommender = new HybridRecommender(products);

  // Unique users across personas + any custom users in interactions
  const userIds = new Set<string>(personas.map((u) => u.id));
  const activeUserIds = new Set<string>();
  for (const interaction of interactions) {
    userIds.add(interaction.userId);
    activeUserIds.add(interaction.userId);
  }

  // Interaction breakdown by type
  const interactionBreakdown: Record<InteractionType, number> = {
    view: 0,
    click: 0,
    like: 0,
    rating: 0,
    add_to_cart: 0,
    purchase: 0,
  };
  for (const interaction of interactions) {
    interactionBreakdown[interaction.interactionType] =
      (interactionBreakdown[interaction.interactionType] ?? 0) + 1;
  }

  // Popular categories computed from actual interactions
  const catCounts = new Map<string, number>();
  const productMap = new Map(products.map((p) => [p.id, p]));
  for (const interaction of interactions) {
    const product = productMap.get(interaction.productId);
    if (product) {
      catCounts.set(product.category, (catCounts.get(product.category) ?? 0) + 1);
    }
  }

  const totalCategoryInteractions = Math.max(interactions.length, 1);
  const categories = ['Audio', 'Workspace', 'Home & Living', 'Carry & Travel'];
  const popularCategories: CategoryMetric[] = categories
    .map((category) => {
      const count = catCounts.get(category) ?? 0;
      const productCount = products.filter((p) => p.category === category).length;
      return {
        category,
        interactions: count,
        productCount,
        sharePercent: Number(((count / totalCategoryInteractions) * 100).toFixed(1)),
      };
    })
    .sort((a, b) => b.interactions - a.interactions);

  // Real Click-Through Rate from recommended surfaces
  const reqMetrics = getRequestMetrics();
  const recEngagements = interactions.filter(
    (i) =>
      (i.source === 'recommended' || i.source === 'feed' || i.source === 'similar') &&
      i.interactionType !== 'view',
  ).length;
  const impressions = Math.max(reqMetrics.recommendationImpressions, 1);
  const recommendationCtr = Number(((recEngagements / impressions) * 100).toFixed(2));

  // Leave-One-Out Offline Evaluation for Precision@K, Recall@K, F1@K, and Catalog Coverage
  let evaluatedUsers = 0;
  let sumPrecision = 0;
  let sumRecall = 0;
  const coveredProductIds = new Set<string>();
  const interactionsByUser = new Map<string, Interaction[]>();
  for (const interaction of interactions) {
    const list = interactionsByUser.get(interaction.userId) ?? [];
    list.push(interaction);
    interactionsByUser.set(interaction.userId, list);
  }

  for (const uid of activeUserIds) {
    const userInts = [...(interactionsByUser.get(uid) ?? [])].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    // Collect distinct products interacted with
    const uniqueProds = [...new Set(userInts.map((item) => item.productId))];

    // Record catalog coverage across live Top-K recs for this user
    const liveRecs = recommender.recommendForUser(uid, interactions, k, false);
    for (const rec of liveRecs.recommendations) {
      coveredProductIds.add(rec.product.id);
    }

    // Need at least 2 distinct products to perform leave-one-out holdout evaluation
    if (uniqueProds.length >= 2) {
      const heldOutProductId = uniqueProds[uniqueProds.length - 1];
      const trainInteractions = interactions.filter(
        (i) => !(i.userId === uid && i.productId === heldOutProductId),
      );

      const recs = recommender.recommendForUser(uid, trainInteractions, k, true);
      const topKIds = new Set(recs.recommendations.map((r) => r.product.id));
      const hit = topKIds.has(heldOutProductId) ? 1 : 0;

      // In leave-one-out with 1 held-out relevant item:
      // Precision@K = hits / K, Recall@K = hits / 1
      sumPrecision += hit / k;
      sumRecall += hit;
      evaluatedUsers += 1;
    }
  }

  const precisionAtK =
    evaluatedUsers > 0 ? Number(((sumPrecision / evaluatedUsers) * 100).toFixed(1)) : 0;
  const recallAtK =
    evaluatedUsers > 0 ? Number(((sumRecall / evaluatedUsers) * 100).toFixed(1)) : 0;
  const f1AtK =
    precisionAtK + recallAtK > 0
      ? Number(((2 * precisionAtK * recallAtK) / (precisionAtK + recallAtK)).toFixed(1))
      : 0;
  const catalogCoverage = Number(
    ((coveredProductIds.size / Math.max(products.length, 1)) * 100).toFixed(1),
  );

  const cacheStats = recommendationCache.stats();

  const recentInteractions = [...interactions]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 12)
    .map((item) => ({
      id: item.id,
      userId: item.userId,
      productId: item.productId,
      productName: productMap.get(item.productId)?.name ?? item.productId,
      interactionType: item.interactionType,
      source: item.source,
      timestamp: item.timestamp,
    }));

  return {
    totalProducts: products.length,
    totalUsers: userIds.size,
    activeUsers: activeUserIds.size,
    totalInteractions: interactions.length,
    recommendationRequests: reqMetrics.recommendationRequests,
    cacheHits: cacheStats.hits,
    cacheMisses: cacheStats.misses,
    cacheHitRate: cacheStats.hitRate,
    recommendationCtr,
    evaluation: {
      k,
      evaluatedUsers,
      precisionAtK,
      recallAtK,
      f1AtK,
      catalogCoverage,
      methodology: `Leave-One-Out holdout evaluation across ${evaluatedUsers} users with ≥2 interacted items (excluding training items from Top-${k} predictions).`,
    },
    popularCategories,
    interactionBreakdown,
    recentInteractions,
  };
}
