import dotenv from 'dotenv';
import { Signal, Lead, OutreachSequence, SDRConfig } from '../types';
import { detectSignalsFromSocialData, aggregateSignals } from '../services/signalDetector';
import { enrichLead, bulkAddLeadsToClay } from '../services/clay';
import { scoreAndRankLeads, filterQualifiedLeads } from '../services/leadScoring';
import { orchestrateBatchOutreach } from '../services/outreachOrchestrator';
import { scrapeSources } from '../../services/scrapeSources';
import { getCronSources } from '../../services/getCronSources';

dotenv.config();

// In-memory store for active sequences (replace with DB in production)
const activeSequences: OutreachSequence[] = [];

/**
 * Default SDR configuration - override via environment variables.
 */
function getConfig(): Partial<SDRConfig> {
  return {
    signals: {
      enableTwitter: true,
      enableLinkedIn: process.env.HEYREACH_API_KEY ? true : false,
      enableNews: false,
      enableJobBoards: false,
      keywords: (process.env.SDR_KEYWORDS || 'AI,LLM,web scraping,data extraction,automation').split(','),
      targetIndustries: (process.env.SDR_TARGET_INDUSTRIES || 'technology,saas,fintech').split(','),
      targetCompanySizes: (process.env.SDR_TARGET_COMPANY_SIZES || '11-50,51-200,201-500').split(','),
    },
    scoring: {
      minScore: parseInt(process.env.SDR_MIN_SCORE || '30'),
      weights: {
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
      },
    },
    outreach: {
      maxDailyEmails: parseInt(process.env.SDR_MAX_DAILY_EMAILS || '50'),
      maxDailyLinkedIn: parseInt(process.env.SDR_MAX_DAILY_LINKEDIN || '25'),
      maxDailySMS: parseInt(process.env.SDR_MAX_DAILY_SMS || '10'),
      delayBetweenSteps: parseInt(process.env.SDR_STEP_DELAY_DAYS || '2'),
      channels: (process.env.SDR_CHANNELS || 'email,linkedin').split(',') as any[],
    },
  };
}

/**
 * Convert signals to leads.
 * Groups signals by company and creates lead objects.
 */
function signalsToLeads(signals: Signal[]): Lead[] {
  const companyMap = new Map<string, Signal[]>();

  for (const signal of signals) {
    const company = signal.companyName?.toLowerCase() || 'unknown';
    if (!companyMap.has(company)) {
      companyMap.set(company, []);
    }
    companyMap.get(company)!.push(signal);
  }

  const leads: Lead[] = [];
  let idx = 0;

  for (const [company, companySignals] of companyMap) {
    // Use the best signal's contact info
    const bestSignal = companySignals.sort((a, b) => b.relevanceScore - a.relevanceScore)[0];
    const contact = bestSignal.contactInfo || {};

    const [firstName = '', lastName = ''] = (contact.name || '').split(' ', 2);

    leads.push({
      id: `lead_${Date.now()}_${idx++}`,
      firstName: firstName || company,
      lastName: lastName || '',
      email: contact.email || '',
      title: contact.title || '',
      company: bestSignal.companyName || company,
      linkedinUrl: contact.linkedinUrl,
      score: 0,
      status: 'new',
      signals: companySignals,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  return leads;
}

/**
 * Main SDR pipeline - runs the full signal-to-outreach flow.
 *
 * Pipeline steps:
 * 1. Collect signals from social data (existing trend monitoring)
 * 2. Convert signals to leads
 * 3. Enrich leads via Clay
 * 4. Score and rank leads
 * 5. Filter qualified leads
 * 6. Generate personalized multi-channel sequences
 * 7. Execute outreach via Instantly, HeyReach, GHL
 */
export async function runSDRPipeline(): Promise<{
  signalsDetected: number;
  leadsCreated: number;
  leadsQualified: number;
  outreachSent: number;
}> {
  console.log('\n========================================');
  console.log('  AI SDR Pipeline Starting...');
  console.log(`  ${new Date().toISOString()}`);
  console.log('========================================\n');

  const config = getConfig();
  const results = {
    signalsDetected: 0,
    leadsCreated: 0,
    leadsQualified: 0,
    outreachSent: 0,
  };

  try {
    // Step 1: Collect signals from existing trend monitoring
    console.log('Step 1: Collecting signals from social data...');
    const cronSources = await getCronSources();
    const rawStories = await scrapeSources(cronSources!);

    const socialSignals = await detectSignalsFromSocialData(
      rawStories || [],
      config.signals?.keywords
    );

    const allSignals = aggregateSignals([socialSignals]);
    results.signalsDetected = allSignals.length;
    console.log(`  -> ${allSignals.length} signals detected\n`);

    if (allSignals.length === 0) {
      console.log('No signals detected, pipeline complete.');
      return results;
    }

    // Step 2: Convert signals to leads
    console.log('Step 2: Converting signals to leads...');
    let leads = signalsToLeads(allSignals);
    results.leadsCreated = leads.length;
    console.log(`  -> ${leads.length} leads created\n`);

    // Step 3: Enrich leads via Clay
    console.log('Step 3: Enriching leads via Clay...');
    if (process.env.CLAY_API_KEY) {
      for (let i = 0; i < leads.length; i++) {
        leads[i] = await enrichLead(leads[i]);
      }
      console.log(`  -> ${leads.length} leads sent for enrichment\n`);
    } else {
      console.log('  -> Clay not configured, skipping enrichment\n');
    }

    // Step 4: Score and rank leads
    console.log('Step 4: Scoring and ranking leads...');
    leads = scoreAndRankLeads(leads, config.scoring?.weights);
    console.log(`  -> Top lead score: ${leads[0]?.score || 0}\n`);

    // Step 5: Filter qualified leads
    console.log('Step 5: Filtering qualified leads...');
    const qualifiedLeads = filterQualifiedLeads(leads, config.scoring?.minScore);
    results.leadsQualified = qualifiedLeads.length;
    console.log(`  -> ${qualifiedLeads.length} qualified leads (min score: ${config.scoring?.minScore})\n`);

    if (qualifiedLeads.length === 0) {
      console.log('No qualified leads, pipeline complete.');
      return results;
    }

    // Step 6 & 7: Generate sequences and execute outreach
    console.log('Step 6: Generating personalized sequences and executing outreach...');
    const outreachCtx = {
      senderName: process.env.SDR_SENDER_NAME,
      senderCompany: process.env.SDR_SENDER_COMPANY,
      valueProposition: process.env.SDR_VALUE_PROPOSITION,
      instantlyCampaignId: process.env.INSTANTLY_CAMPAIGN_ID,
      heyreachCampaignId: process.env.HEYREACH_CAMPAIGN_ID,
    };

    const outreachResults = await orchestrateBatchOutreach(qualifiedLeads, outreachCtx, {
      maxDailyEmails: config.outreach?.maxDailyEmails,
      maxDailyLinkedIn: config.outreach?.maxDailyLinkedIn,
      maxDailySMS: config.outreach?.maxDailySMS,
    });

    results.outreachSent = outreachResults.succeeded;

    // Store active sequences for follow-ups
    activeSequences.push(...outreachResults.sequences);

    console.log('\n========================================');
    console.log('  AI SDR Pipeline Complete');
    console.log('========================================');
    console.log(`  Signals detected:  ${results.signalsDetected}`);
    console.log(`  Leads created:     ${results.leadsCreated}`);
    console.log(`  Leads qualified:   ${results.leadsQualified}`);
    console.log(`  Outreach sent:     ${results.outreachSent}`);
    console.log('========================================\n');

    return results;
  } catch (error) {
    console.error('SDR Pipeline error:', error);
    return results;
  }
}

/**
 * Get active sequences (for follow-up processing).
 */
export function getActiveSequences(): OutreachSequence[] {
  return activeSequences.filter(s => s.status === 'active');
}
