import {
  AnalyticsSummary,
  AssistantResponse,
  FeedbackStats,
  FeedResponse,
  HealthResponse,
  InteractionInput,
  InteractionsResponse,
  ProductsResponse,
  RecommendationFeedbackInput,
  RecommendationFeedbackItem,
  RecommendationRequest,
  RecommendationsResponse,
  SimilarRecommendationsResponse,
  UsersResponse,
} from '../types.ts';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public payload?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function errorMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const candidate = (payload as { error?: unknown; message?: unknown }).error ??
    (payload as { message?: unknown }).message;
  return typeof candidate === 'string' && candidate.trim() ? candidate : null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError('Cannot reach the backend. Start the server and try again.', 0);
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new ApiError(errorMessage(payload) ?? `Request failed (HTTP ${response.status})`, response.status, payload);
  }

  return payload as T;
}

function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

export const api = {
  baseUrl: API_BASE_URL,

  getHealth: () => request<HealthResponse>('/api/health'),

  getUsers: () => request<UsersResponse>('/api/users'),

  getProducts: (params: { q?: string; category?: string; sort?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.q?.trim()) query.set('q', params.q.trim());
    if (params.category && params.category !== 'All') query.set('category', params.category);
    if (params.sort) query.set('sort', params.sort);
    const suffix = query.toString();
    return request<ProductsResponse>(`/api/products${suffix ? `?${suffix}` : ''}`);
  },

  getRecommendations: (payload: RecommendationRequest) =>
    request<RecommendationsResponse>('/api/recommendations', {
      method: 'POST',
      body: jsonBody(payload),
    }),

  getSimilarRecommendations: (productId: string, k = 3) =>
    request<SimilarRecommendationsResponse>(
      `/api/recommendations/similar/${encodeURIComponent(productId)}?k=${k}`,
    ),

  getFeed: (userId: string) =>
    request<FeedResponse>(`/api/feed/${encodeURIComponent(userId)}`),

  getInteractions: (userId: string) =>
    request<InteractionsResponse>(`/api/interactions/${encodeURIComponent(userId)}`),

  postInteraction: (payload: InteractionInput) =>
    request<{ status: string; interaction: unknown }>('/api/interactions', {
      method: 'POST',
      body: jsonBody(payload),
    }),

  deleteInteractions: (userId: string) =>
    request<{ status: string; userId: string }>(
      `/api/interactions/${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    ),

  postRecommendationFeedback: (payload: RecommendationFeedbackInput) =>
    request<{ status: string; feedback: RecommendationFeedbackItem }>(
      '/api/recommendations/feedback',
      { method: 'POST', body: jsonBody(payload) },
    ),

  getFeedbackStats: () => request<FeedbackStats>('/api/recommendations/feedback/stats'),

  getFeedback: (userId: string) =>
    request<{ userId: string; total: number; feedback: RecommendationFeedbackItem[] }>(
      `/api/recommendations/feedback/${encodeURIComponent(userId)}`,
    ),

  deleteFeedback: (userId: string) =>
    request<{ status: string; userId: string; removed: number }>(
      `/api/recommendations/feedback/${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    ),

  getAnalytics: (k = 4) => request<AnalyticsSummary>(`/api/analytics?k=${k}`),

  postAssistant: (payload: {
    message: string;
    userId: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  }) =>
    request<AssistantResponse>('/api/assistant', {
      method: 'POST',
      body: jsonBody(payload),
    }),
};
