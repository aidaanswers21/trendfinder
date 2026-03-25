import dotenv from 'dotenv';
import OpenAI from 'openai';
import { z } from 'zod';
import { zodResponseFormat } from 'openai/helpers/zod';
import { Lead, OutreachChannel, PersonalizedMessage, OutreachSequence, OutreachStep } from '../types';

dotenv.config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const PersonalizedEmailSchema = z.object({
  subject: z.string(),
  body: z.string(),
  personalizationPoints: z.array(z.string()),
});

const PersonalizedLinkedInSchema = z.object({
  connectionNote: z.string(),
  followUpMessage: z.string(),
  personalizationPoints: z.array(z.string()),
});

const PersonalizedSMSSchema = z.object({
  message: z.string(),
  personalizationPoints: z.array(z.string()),
});

const OutreachSequenceSchema = z.object({
  steps: z.array(z.object({
    channel: z.enum(['email', 'linkedin', 'sms']),
    type: z.string(),
    delayDays: z.number(),
    subject: z.string().optional(),
    content: z.string(),
  })),
});

/**
 * Generate a personalized email for a lead based on their signals and data.
 */
export async function generatePersonalizedEmail(
  lead: Lead,
  context?: { senderName?: string; senderCompany?: string; valueProposition?: string }
): Promise<PersonalizedMessage | null> {
  const signalContext = lead.signals
    .map(s => `- ${s.type}: ${s.description}`)
    .join('\n');

  const enrichmentContext = lead.enrichmentData
    ? `\nCompany info: ${lead.enrichmentData.companyDescription || 'N/A'}
Tech stack: ${lead.enrichmentData.companyTechStack?.join(', ') || 'N/A'}
Recent news: ${lead.enrichmentData.recentNews?.join('; ') || 'N/A'}
Headcount: ${lead.enrichmentData.companyHeadcount || 'N/A'}`
    : '';

  try {
    const completion = await openai.beta.chat.completions.parse({
      model: 'gpt-4o',
      messages: [{
        role: 'user',
        content: `Write a personalized cold outreach email for this prospect. The email should be concise (3-5 sentences), reference a specific signal or insight about them, and include a clear CTA.

Prospect:
- Name: ${lead.firstName} ${lead.lastName}
- Title: ${lead.title}
- Company: ${lead.company}
- Industry: ${lead.industry || 'N/A'}
${enrichmentContext}

Buying signals detected:
${signalContext}

Sender: ${context?.senderName || '[Your Name]'} from ${context?.senderCompany || '[Your Company]'}
Value proposition: ${context?.valueProposition || 'We help companies grow faster with our solution.'}

Rules:
- Keep the subject line under 50 characters, curiosity-driven, no clickbait
- Open with something specific about THEM (not about us)
- Reference the buying signal naturally without being creepy
- One clear call-to-action (e.g., quick call, reply)
- No generic filler ("I hope this finds you well")
- Conversational tone, not salesy
- Under 150 words total`,
      }],
      response_format: zodResponseFormat(PersonalizedEmailSchema, 'email'),
    });

    const parsed = completion.choices[0].message.parsed;
    if (!parsed) return null;

    return {
      subject: parsed.subject,
      body: parsed.body,
      channel: 'email',
      personalizationPoints: parsed.personalizationPoints,
    };
  } catch (error) {
    console.error('Error generating personalized email:', error);
    return null;
  }
}

/**
 * Generate a personalized LinkedIn message for a lead.
 */
export async function generatePersonalizedLinkedIn(
  lead: Lead,
  context?: { senderName?: string; senderCompany?: string; valueProposition?: string }
): Promise<{ connectionNote: PersonalizedMessage; followUp: PersonalizedMessage } | null> {
  const signalContext = lead.signals
    .map(s => `- ${s.type}: ${s.description}`)
    .join('\n');

  try {
    const completion = await openai.beta.chat.completions.parse({
      model: 'gpt-4o',
      messages: [{
        role: 'user',
        content: `Write LinkedIn outreach messages for this prospect.

Prospect:
- Name: ${lead.firstName} ${lead.lastName}
- Title: ${lead.title}
- Company: ${lead.company}

Signals:
${signalContext}

Sender: ${context?.senderName || '[Your Name]'} from ${context?.senderCompany || '[Your Company]'}
Value prop: ${context?.valueProposition || 'We help companies grow faster.'}

Write TWO messages:
1. Connection request note (max 300 characters) - friendly, reference something specific
2. Follow-up message (sent after they accept, max 500 characters) - add value, soft CTA

Be conversational and genuine. No corporate speak.`,
      }],
      response_format: zodResponseFormat(PersonalizedLinkedInSchema, 'linkedin'),
    });

    const parsed = completion.choices[0].message.parsed;
    if (!parsed) return null;

    return {
      connectionNote: {
        body: parsed.connectionNote,
        channel: 'linkedin',
        personalizationPoints: parsed.personalizationPoints,
      },
      followUp: {
        body: parsed.followUpMessage,
        channel: 'linkedin',
        personalizationPoints: parsed.personalizationPoints,
      },
    };
  } catch (error) {
    console.error('Error generating LinkedIn messages:', error);
    return null;
  }
}

/**
 * Generate a personalized SMS for a lead.
 */
export async function generatePersonalizedSMS(
  lead: Lead,
  context?: { senderName?: string; senderCompany?: string }
): Promise<PersonalizedMessage | null> {
  const topSignal = lead.signals[0];

  try {
    const completion = await openai.beta.chat.completions.parse({
      model: 'gpt-4o',
      messages: [{
        role: 'user',
        content: `Write a brief SMS for B2B outreach. Max 160 characters.

Prospect: ${lead.firstName} ${lead.lastName}, ${lead.title} at ${lead.company}
Signal: ${topSignal?.description || 'Matched our ICP'}
Sender: ${context?.senderName || '[Name]'}

Keep it casual, friendly, and reference ONE specific thing. Include a soft CTA.`,
      }],
      response_format: zodResponseFormat(PersonalizedSMSSchema, 'sms'),
    });

    const parsed = completion.choices[0].message.parsed;
    if (!parsed) return null;

    return {
      body: parsed.message,
      channel: 'sms',
      personalizationPoints: parsed.personalizationPoints,
    };
  } catch (error) {
    console.error('Error generating personalized SMS:', error);
    return null;
  }
}

/**
 * Generate a full multi-channel outreach sequence for a lead.
 */
export async function generateOutreachSequence(
  lead: Lead,
  channels: OutreachChannel[],
  context?: { senderName?: string; senderCompany?: string; valueProposition?: string }
): Promise<OutreachSequence | null> {
  const signalContext = lead.signals
    .map(s => `- ${s.type}: ${s.description}`)
    .join('\n');

  const channelList = channels.join(', ');

  try {
    const completion = await openai.beta.chat.completions.parse({
      model: 'gpt-4o',
      messages: [{
        role: 'user',
        content: `Design a multi-channel outreach sequence for this prospect. Use these channels: ${channelList}.

Prospect:
- Name: ${lead.firstName} ${lead.lastName}
- Title: ${lead.title}
- Company: ${lead.company}
- Industry: ${lead.industry || 'N/A'}
- Score: ${lead.score}/100

Signals:
${signalContext}

Sender: ${context?.senderName || '[Your Name]'} from ${context?.senderCompany || '[Your Company]'}
Value prop: ${context?.valueProposition || 'We help companies grow faster.'}

Create a 5-7 step sequence over 14-21 days. Rules:
- Start with the strongest channel for this lead
- Vary channels to avoid being annoying on any single one
- Each touchpoint should add new value or angle
- Email subjects under 50 chars
- LinkedIn messages under 500 chars
- SMS under 160 chars
- Include appropriate delays between steps
- Escalate urgency slightly but stay professional
- Reference different signals/angles in each step`,
      }],
      response_format: zodResponseFormat(OutreachSequenceSchema, 'sequence'),
    });

    const parsed = completion.choices[0].message.parsed;
    if (!parsed) return null;

    const steps: OutreachStep[] = parsed.steps.map(s => ({
      channel: s.channel as OutreachChannel,
      type: s.type,
      delayDays: s.delayDays,
      content: s.content,
      subject: s.subject,
    }));

    return {
      id: `seq_${Date.now()}_${lead.id}`,
      name: `Sequence for ${lead.firstName} ${lead.lastName}`,
      leadId: lead.id,
      steps,
      currentStep: 0,
      status: 'active',
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error('Error generating outreach sequence:', error);
    return null;
  }
}
