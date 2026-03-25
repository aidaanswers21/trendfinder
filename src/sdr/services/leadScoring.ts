import { Lead, Signal, SignalType } from '../types';

// Default scoring weights per signal type
const DEFAULT_WEIGHTS: Record<SignalType, number> = {
  hiring: 15,
  funding: 25,
  tech_adoption: 20,
  content_engagement: 10,
  job_change: 15,
  company_growth: 20,
  product_launch: 15,
  pain_point: 30,
  competitor_mention: 25,
  intent_keyword: 35,
};

// Firmographic scoring bonuses
const COMPANY_SIZE_SCORES: Record<string, number> = {
  '1-10': 5,
  '11-50': 10,
  '51-200': 15,
  '201-500': 20,
  '501-1000': 15,
  '1001-5000': 10,
  '5001+': 5,
};

const SENIORITY_KEYWORDS: Record<string, number> = {
  'ceo': 20,
  'cto': 20,
  'coo': 15,
  'cmo': 15,
  'vp': 18,
  'vice president': 18,
  'director': 15,
  'head of': 15,
  'manager': 10,
  'lead': 8,
  'founder': 20,
  'co-founder': 20,
  'owner': 18,
};

/**
 * Score a lead based on signals, firmographics, and engagement.
 */
export function scoreLead(
  lead: Lead,
  weights: Partial<Record<SignalType, number>> = {}
): number {
  const mergedWeights = { ...DEFAULT_WEIGHTS, ...weights };
  let score = 0;

  // 1. Signal-based scoring
  for (const signal of lead.signals) {
    const signalWeight = mergedWeights[signal.type] || 10;
    const adjustedWeight = signalWeight * (signal.relevanceScore / 100);
    score += adjustedWeight;
  }

  // 2. Multiple signals bonus (compound interest)
  const uniqueSignalTypes = new Set(lead.signals.map(s => s.type));
  if (uniqueSignalTypes.size >= 3) {
    score *= 1.3; // 30% bonus for 3+ different signal types
  } else if (uniqueSignalTypes.size >= 2) {
    score *= 1.15; // 15% bonus for 2 different signal types
  }

  // 3. Seniority scoring
  if (lead.title) {
    const titleLower = lead.title.toLowerCase();
    for (const [keyword, bonus] of Object.entries(SENIORITY_KEYWORDS)) {
      if (titleLower.includes(keyword)) {
        score += bonus;
        break; // Only count highest matching seniority
      }
    }
  }

  // 4. Company size scoring
  if (lead.companySize && COMPANY_SIZE_SCORES[lead.companySize]) {
    score += COMPANY_SIZE_SCORES[lead.companySize];
  }

  // 5. Data completeness bonus
  if (lead.email) score += 5;
  if (lead.linkedinUrl) score += 5;
  if (lead.phone) score += 5;
  if (lead.companyDomain) score += 3;

  // 6. Recency bonus (signals from last 24h get a boost)
  const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const recentSignals = lead.signals.filter(
    s => new Date(s.detectedAt).getTime() > oneDayAgo
  );
  if (recentSignals.length > 0) {
    score *= 1.1; // 10% recency boost
  }

  // Cap at 100
  return Math.min(Math.round(score), 100);
}

/**
 * Score and rank a list of leads.
 */
export function scoreAndRankLeads(
  leads: Lead[],
  weights?: Partial<Record<SignalType, number>>
): Lead[] {
  return leads
    .map(lead => ({
      ...lead,
      score: scoreLead(lead, weights),
      status: 'scored' as const,
    }))
    .sort((a, b) => b.score - a.score);
}

/**
 * Filter leads by minimum score threshold.
 */
export function filterQualifiedLeads(leads: Lead[], minScore: number = 30): Lead[] {
  return leads.filter(lead => lead.score >= minScore);
}

/**
 * Determine the best outreach channels based on available data and score.
 */
export function recommendChannels(lead: Lead): Array<'email' | 'linkedin' | 'sms'> {
  const channels: Array<'email' | 'linkedin' | 'sms'> = [];

  // Email is always primary if available
  if (lead.email) channels.push('email');

  // LinkedIn for high-value leads
  if (lead.linkedinUrl && lead.score >= 40) channels.push('linkedin');

  // SMS for very high-value leads with phone
  if (lead.phone && lead.score >= 70) channels.push('sms');

  return channels;
}
