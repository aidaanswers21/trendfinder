import dotenv from 'dotenv';
import { Lead, OutreachSequence, OutreachStep, OutreachChannel } from '../types';
import * as instantly from './instantly';
import * as heyreach from './heyreach';
import * as ghl from './ghl';
import { generateOutreachSequence, generatePersonalizedEmail, generatePersonalizedLinkedIn, generatePersonalizedSMS } from './personalizer';
import { recommendChannels } from './leadScoring';

dotenv.config();

interface OutreachResult {
  leadId: string;
  channel: OutreachChannel;
  success: boolean;
  error?: string;
}

interface OutreachContext {
  senderName?: string;
  senderCompany?: string;
  valueProposition?: string;
  instantlyCampaignId?: string;
  heyreachCampaignId?: string;
}

/**
 * Execute a single outreach step for a lead.
 */
async function executeStep(
  lead: Lead,
  step: OutreachStep,
  ctx: OutreachContext
): Promise<OutreachResult> {
  const result: OutreachResult = {
    leadId: lead.id,
    channel: step.channel,
    success: false,
  };

  try {
    switch (step.channel) {
      case 'email': {
        const campaignId = ctx.instantlyCampaignId || process.env.INSTANTLY_CAMPAIGN_ID;
        if (!campaignId) {
          result.error = 'No Instantly campaign ID configured';
          break;
        }
        result.success = await instantly.addLeadToCampaign(lead, campaignId, {
          subject: step.subject,
          body: step.content,
        });
        break;
      }

      case 'linkedin': {
        const campaignId = ctx.heyreachCampaignId || process.env.HEYREACH_CAMPAIGN_ID;
        if (!campaignId) {
          result.error = 'No HeyReach campaign ID configured';
          break;
        }
        result.success = await heyreach.addLeadToCampaign(lead, campaignId, step.content);
        break;
      }

      case 'sms': {
        // First sync to GHL to get a contact ID, then send SMS
        const ghlResult = await ghl.syncLeadToGHL(lead);
        if (ghlResult.contactId) {
          result.success = await ghl.sendSMS(ghlResult.contactId, step.content);
        } else {
          result.error = 'Could not create GHL contact for SMS';
        }
        break;
      }

      case 'call': {
        // For calls, we create the contact and opportunity in GHL
        // and let the sales team handle the actual call
        const ghlResult = await ghl.syncLeadToGHL(lead);
        if (ghlResult.contactId) {
          console.log(`Call task created for ${lead.firstName} ${lead.lastName} in GHL`);
          result.success = true;
        } else {
          result.error = 'Could not create GHL contact for call task';
        }
        break;
      }

      default:
        result.error = `Unknown channel: ${step.channel}`;
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  }

  if (result.success) {
    console.log(`[${step.channel.toUpperCase()}] Outreach sent to ${lead.firstName} ${lead.lastName}`);
  } else {
    console.error(`[${step.channel.toUpperCase()}] Failed for ${lead.email}: ${result.error}`);
  }

  return result;
}

/**
 * Orchestrate multi-channel outreach for a single lead.
 * Generates a personalized sequence and executes the first step.
 */
export async function orchestrateLeadOutreach(
  lead: Lead,
  ctx: OutreachContext
): Promise<{ sequence: OutreachSequence | null; firstStepResult: OutreachResult | null }> {
  console.log(`\nOrchestrating outreach for ${lead.firstName} ${lead.lastName} (score: ${lead.score})...`);

  // Determine channels based on lead data
  const channels = recommendChannels(lead);
  if (channels.length === 0) {
    console.warn(`No viable channels for ${lead.email}`);
    return { sequence: null, firstStepResult: null };
  }

  // Generate personalized sequence
  const sequence = await generateOutreachSequence(lead, channels, ctx);
  if (!sequence || sequence.steps.length === 0) {
    console.warn(`Could not generate sequence for ${lead.email}`);
    return { sequence: null, firstStepResult: null };
  }

  // Sync lead to GHL CRM regardless of channel
  await ghl.syncLeadToGHL(lead);

  // Execute the first step immediately
  const firstStep = sequence.steps[0];
  const firstStepResult = await executeStep(lead, firstStep, ctx);

  if (firstStepResult.success) {
    sequence.currentStep = 1;
    lead.status = 'contacted';
  }

  return { sequence, firstStepResult };
}

/**
 * Orchestrate outreach for a batch of qualified leads.
 */
export async function orchestrateBatchOutreach(
  leads: Lead[],
  ctx: OutreachContext,
  options?: { maxDailyEmails?: number; maxDailyLinkedIn?: number; maxDailySMS?: number }
): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
  sequences: OutreachSequence[];
}> {
  const maxEmails = options?.maxDailyEmails ?? 50;
  const maxLinkedIn = options?.maxDailyLinkedIn ?? 25;
  const maxSMS = options?.maxDailySMS ?? 10;

  let emailCount = 0;
  let linkedinCount = 0;
  let smsCount = 0;
  let succeeded = 0;
  let failed = 0;
  const sequences: OutreachSequence[] = [];

  console.log(`\n=== Starting batch outreach for ${leads.length} leads ===`);
  console.log(`Daily limits: Email=${maxEmails}, LinkedIn=${maxLinkedIn}, SMS=${maxSMS}\n`);

  for (const lead of leads) {
    // Check daily limits
    const channels = recommendChannels(lead);
    const availableChannels = channels.filter(ch => {
      if (ch === 'email' && emailCount >= maxEmails) return false;
      if (ch === 'linkedin' && linkedinCount >= maxLinkedIn) return false;
      if (ch === 'sms' && smsCount >= maxSMS) return false;
      return true;
    });

    if (availableChannels.length === 0) {
      console.log(`Daily limits reached, stopping batch outreach`);
      break;
    }

    const result = await orchestrateLeadOutreach(lead, ctx);

    if (result.sequence) {
      sequences.push(result.sequence);
    }

    if (result.firstStepResult?.success) {
      succeeded++;
      // Track channel usage
      switch (result.firstStepResult.channel) {
        case 'email': emailCount++; break;
        case 'linkedin': linkedinCount++; break;
        case 'sms': smsCount++; break;
      }
    } else {
      failed++;
    }

    // Small delay between leads to avoid rate limits
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  console.log(`\n=== Batch outreach complete ===`);
  console.log(`Processed: ${succeeded + failed}, Succeeded: ${succeeded}, Failed: ${failed}`);
  console.log(`Channels used: Email=${emailCount}, LinkedIn=${linkedinCount}, SMS=${smsCount}`);

  return { processed: succeeded + failed, succeeded, failed, sequences };
}

/**
 * Execute a follow-up step for an existing sequence.
 * Call this on subsequent days to progress through the sequence.
 */
export async function executeFollowUpStep(
  lead: Lead,
  sequence: OutreachSequence,
  ctx: OutreachContext
): Promise<OutreachResult | null> {
  if (sequence.status !== 'active') {
    console.log(`Sequence ${sequence.id} is ${sequence.status}, skipping`);
    return null;
  }

  if (sequence.currentStep >= sequence.steps.length) {
    sequence.status = 'completed';
    console.log(`Sequence ${sequence.id} completed all steps`);
    return null;
  }

  const step = sequence.steps[sequence.currentStep];
  const result = await executeStep(lead, step, ctx);

  if (result.success) {
    sequence.currentStep++;
    if (sequence.currentStep >= sequence.steps.length) {
      sequence.status = 'completed';
    }
  }

  return result;
}
