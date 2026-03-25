// ============================================================
// AI SDR System - Core Types & Interfaces
// ============================================================

// --- Signals ---

export type SignalType =
  | 'hiring'
  | 'funding'
  | 'tech_adoption'
  | 'content_engagement'
  | 'job_change'
  | 'company_growth'
  | 'product_launch'
  | 'pain_point'
  | 'competitor_mention'
  | 'intent_keyword';

export interface Signal {
  id: string;
  type: SignalType;
  source: string; // e.g. 'twitter', 'linkedin', 'news', 'job_board'
  description: string;
  relevanceScore: number; // 0-100
  detectedAt: string;
  rawData: Record<string, any>;
  companyName?: string;
  contactInfo?: {
    name?: string;
    title?: string;
    email?: string;
    linkedinUrl?: string;
  };
}

// --- Leads ---

export type LeadStatus =
  | 'new'
  | 'enriched'
  | 'scored'
  | 'sequenced'
  | 'contacted'
  | 'replied'
  | 'meeting_booked'
  | 'disqualified';

export interface Lead {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  title: string;
  company: string;
  companyDomain?: string;
  linkedinUrl?: string;
  location?: string;
  industry?: string;
  companySize?: string;
  revenue?: string;
  technologies?: string[];
  score: number; // 0-100
  status: LeadStatus;
  signals: Signal[];
  enrichmentData?: ClayEnrichmentData;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

// --- Clay ---

export interface ClayEnrichmentData {
  companyDescription?: string;
  companyFunding?: string;
  companyHeadcount?: number;
  companyTechStack?: string[];
  recentNews?: string[];
  socialProfiles?: Record<string, string>;
  customFields?: Record<string, any>;
}

export interface ClayTableRow {
  id: string;
  fields: Record<string, any>;
}

export interface ClayWebhookPayload {
  table_id: string;
  row_id: string;
  fields: Record<string, any>;
}

// --- Instantly ---

export interface InstantlyCampaign {
  id: string;
  name: string;
  status: 'active' | 'paused' | 'completed' | 'draft';
  dailyLimit?: number;
}

export interface InstantlyLead {
  email: string;
  first_name: string;
  last_name: string;
  company_name?: string;
  personalization?: string;
  custom_variables?: Record<string, string>;
}

export interface InstantlyEmailAccount {
  email: string;
  warmup_status?: string;
}

// --- HeyReach ---

export interface HeyReachCampaign {
  id: string;
  name: string;
  status: string;
}

export interface HeyReachLead {
  linkedinUrl: string;
  firstName: string;
  lastName: string;
  companyName?: string;
  title?: string;
  personalNote?: string;
}

export interface HeyReachSequenceStep {
  type: 'connection_request' | 'message' | 'inmail' | 'view_profile' | 'follow';
  content?: string;
  delayDays: number;
}

// --- GoHighLevel (GHL) ---

export interface GHLContact {
  id?: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  companyName?: string;
  tags?: string[];
  customFields?: Record<string, string>;
  source?: string;
}

export interface GHLOpportunity {
  id?: string;
  title: string;
  contactId: string;
  pipelineId: string;
  stageId: string;
  monetaryValue?: number;
  status?: 'open' | 'won' | 'lost' | 'abandoned';
}

export interface GHLCampaign {
  id: string;
  name: string;
  status: string;
}

// --- Outreach Orchestration ---

export type OutreachChannel = 'email' | 'linkedin' | 'sms' | 'call';

export interface OutreachStep {
  channel: OutreachChannel;
  type: string; // e.g. 'initial_email', 'follow_up', 'connection_request', 'sms_intro'
  delayDays: number;
  content: string;
  subject?: string; // for emails
}

export interface OutreachSequence {
  id: string;
  name: string;
  leadId: string;
  steps: OutreachStep[];
  currentStep: number;
  status: 'active' | 'paused' | 'completed' | 'replied';
  createdAt: string;
}

export interface PersonalizedMessage {
  subject?: string;
  body: string;
  channel: OutreachChannel;
  personalizationPoints: string[];
}

// --- Configuration ---

export interface SDRConfig {
  signals: {
    enableTwitter: boolean;
    enableLinkedIn: boolean;
    enableNews: boolean;
    enableJobBoards: boolean;
    keywords: string[];
    targetIndustries: string[];
    targetCompanySizes: string[];
  };
  scoring: {
    minScore: number; // minimum score to trigger outreach
    weights: Record<SignalType, number>;
  };
  outreach: {
    maxDailyEmails: number;
    maxDailyLinkedIn: number;
    maxDailySMS: number;
    delayBetweenSteps: number; // days
    channels: OutreachChannel[];
  };
  clay: {
    apiKey: string;
    tableId?: string;
  };
  instantly: {
    apiKey: string;
    campaignId?: string;
  };
  heyreach: {
    apiKey: string;
    campaignId?: string;
  };
  ghl: {
    apiKey: string;
    locationId: string;
    pipelineId?: string;
  };
}
