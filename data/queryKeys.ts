// Centralised TanStack Query keys. One file = no typos, easy invalidation.

export const QK = {
  homeDashboard: (userId: string | null) => ['home-dashboard', userId] as const,
  profile: (userId: string | null) => ['profile', userId] as const,
  cards: (userId: string | null) => ['cards', userId] as const,
  pointsPortfolio: (userId: string | null) => ['points-portfolio', userId] as const,
  velocoinsBalance: (userId: string | null) => ['velocoins-balance', userId] as const,
  velocoinsHistory: (userId: string | null) => ['velocoins-history', userId] as const,
  localPartners: (city: string | null) => ['local-partners', city] as const,
  creditScore: (userId: string | null) => ['credit-score', userId] as const,
  recommendedAd: (userId: string | null) => ['recommended-ad', userId] as const,
};
