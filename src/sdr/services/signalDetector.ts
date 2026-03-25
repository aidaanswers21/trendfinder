import dotenv from 'dotenv';
import OpenAI from 'openai';
import { z } from 'zod';
import { zodResponseFormat } from 'openai/helpers/zod';
import { Signal, SignalType } from '../types';

dotenv.config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Schema for AI-extracted signals
const ExtractedSignalsSchema = z.object({
  signals: z.array(z.object({
    type: z.enum([
      'hiring', 'funding', 'tech_adoption', 'content_engagement',
      'job_change', 'company_growth', 'product_launch', 'pain_point',
      'competitor_mention', 'intent_keyword',
    ]),
    description: z.string(),
    companyName: z.string(),
    contactName: z.string().optional(),
    contactTitle: z.string().optional(),
    contactLinkedin: z.string().optional(),
    relevanceScore: z.number(),
    reasoning: z.string(),
  })),
});

/**
 * Detect buying signals from raw tweet/social data (existing trend pipeline output).
 */
export async function detectSignalsFromSocialData(
  rawStories: any[],
  targetKeywords: string[] = []
): Promise<Signal[]> {
  if (!rawStories.length) {
    console.log('No stories to analyze for signals');
    return [];
  }

  const storiesText = rawStories.map(s =>
    `[${s.link || 'no-link'}] ${s.headline || s.text || ''}`
  ).join('\n');

  const keywordContext = targetKeywords.length
    ? `\nTarget keywords/topics to watch for: ${targetKeywords.join(', ')}`
    : '';

  try {
    const completion = await openai.beta.chat.completions.parse({
      model: 'gpt-4o',
      messages: [{
        role: 'user',
        content: `You are an AI SDR signal detection engine. Analyze the following social media posts and identify buying signals that indicate a company or person might be a good prospect for outreach.

Buying signal types to detect:
- hiring: Company is hiring for relevant roles (indicates growth/budget)
- funding: Company raised funding or announced revenue milestones
- tech_adoption: Company adopted new technology or tools
- content_engagement: Person engaged with relevant content or asked questions
- job_change: Person changed jobs recently (new role = new budget)
- company_growth: Company expanding, opening offices, or growing team
- product_launch: Company launching new products (may need complementary tools)
- pain_point: Person or company expressing frustration with current tools
- competitor_mention: Mention of competitor products (potential switch opportunity)
- intent_keyword: Explicit mention of looking for solutions
${keywordContext}

For each signal, provide:
- The signal type
- A clear description of what was detected
- The company name involved
- Contact info if available (name, title, LinkedIn)
- Relevance score (0-100, higher = stronger buying signal)
- Brief reasoning for why this is a signal

Posts to analyze:
${storiesText}

Only return genuine buying signals. Do not fabricate signals that aren't present in the data.`,
      }],
      response_format: zodResponseFormat(ExtractedSignalsSchema, 'signals'),
    });

    const parsed = completion.choices[0].message.parsed;
    if (!parsed) return [];

    const signals: Signal[] = parsed.signals.map((s, i) => ({
      id: `sig_${Date.now()}_${i}`,
      type: s.type as SignalType,
      source: 'twitter',
      description: s.description,
      relevanceScore: s.relevanceScore,
      detectedAt: new Date().toISOString(),
      companyName: s.companyName,
      contactInfo: {
        name: s.contactName,
        title: s.contactTitle,
        linkedinUrl: s.contactLinkedin,
      },
      rawData: { original: rawStories[i] },
    }));

    console.log(`Detected ${signals.length} buying signals from ${rawStories.length} posts`);
    return signals;
  } catch (error) {
    console.error('Error detecting signals:', error);
    return [];
  }
}

/**
 * Detect signals from news/RSS data.
 */
export async function detectSignalsFromNews(
  newsItems: Array<{ title: string; url: string; summary?: string }>
): Promise<Signal[]> {
  if (!newsItems.length) return [];

  const newsText = newsItems.map(n =>
    `[${n.url}] ${n.title}${n.summary ? ` - ${n.summary}` : ''}`
  ).join('\n');

  try {
    const completion = await openai.beta.chat.completions.parse({
      model: 'gpt-4o',
      messages: [{
        role: 'user',
        content: `Analyze the following news items and identify buying signals for B2B sales outreach. Look for funding announcements, product launches, hiring sprees, technology changes, and pain points.

News items:
${newsText}

Return only genuine buying signals with company names and relevance scores (0-100).`,
      }],
      response_format: zodResponseFormat(ExtractedSignalsSchema, 'signals'),
    });

    const parsed = completion.choices[0].message.parsed;
    if (!parsed) return [];

    return parsed.signals.map((s, i) => ({
      id: `sig_news_${Date.now()}_${i}`,
      type: s.type as SignalType,
      source: 'news',
      description: s.description,
      relevanceScore: s.relevanceScore,
      detectedAt: new Date().toISOString(),
      companyName: s.companyName,
      contactInfo: {
        name: s.contactName,
        title: s.contactTitle,
        linkedinUrl: s.contactLinkedin,
      },
      rawData: { original: newsItems[i] },
    }));
  } catch (error) {
    console.error('Error detecting signals from news:', error);
    return [];
  }
}

/**
 * Detect signals from job postings.
 */
export async function detectSignalsFromJobPostings(
  jobPostings: Array<{ title: string; company: string; description: string; url?: string }>
): Promise<Signal[]> {
  if (!jobPostings.length) return [];

  const jobsText = jobPostings.map(j =>
    `Company: ${j.company} | Role: ${j.title} | ${j.description.slice(0, 300)}`
  ).join('\n\n');

  try {
    const completion = await openai.beta.chat.completions.parse({
      model: 'gpt-4o',
      messages: [{
        role: 'user',
        content: `Analyze these job postings for buying signals. Companies hiring for certain roles often need specific tools/services. Identify signals like:
- Hiring for roles that indicate new initiatives or tool purchases
- Job descriptions mentioning pain points or specific technology needs
- Growth indicators (multiple open roles, new departments)

Job postings:
${jobsText}

Return buying signals with relevance scores.`,
      }],
      response_format: zodResponseFormat(ExtractedSignalsSchema, 'signals'),
    });

    const parsed = completion.choices[0].message.parsed;
    if (!parsed) return [];

    return parsed.signals.map((s, i) => ({
      id: `sig_jobs_${Date.now()}_${i}`,
      type: s.type as SignalType,
      source: 'job_board',
      description: s.description,
      relevanceScore: s.relevanceScore,
      detectedAt: new Date().toISOString(),
      companyName: s.companyName,
      contactInfo: {
        name: s.contactName,
        title: s.contactTitle,
      },
      rawData: { original: jobPostings[i] },
    }));
  } catch (error) {
    console.error('Error detecting signals from job postings:', error);
    return [];
  }
}

/**
 * Aggregate and deduplicate signals from multiple sources.
 */
export function aggregateSignals(signalSets: Signal[][]): Signal[] {
  const allSignals = signalSets.flat();

  // Deduplicate by company + signal type
  const seen = new Map<string, Signal>();
  for (const signal of allSignals) {
    const key = `${signal.companyName?.toLowerCase()}_${signal.type}`;
    const existing = seen.get(key);
    if (!existing || signal.relevanceScore > existing.relevanceScore) {
      seen.set(key, signal);
    }
  }

  // Sort by relevance score descending
  return Array.from(seen.values()).sort((a, b) => b.relevanceScore - a.relevanceScore);
}
