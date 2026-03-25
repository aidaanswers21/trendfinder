import dotenv from 'dotenv';
import { Lead, InstantlyCampaign, InstantlyLead } from '../types';

dotenv.config();

const INSTANTLY_API_BASE = 'https://api.instantly.ai/api/v2';

function getHeaders(): Record<string, string> {
  return {
    'Authorization': `Bearer ${process.env.INSTANTLY_API_KEY}`,
    'Content-Type': 'application/json',
  };
}

/**
 * List all campaigns in Instantly.
 */
export async function listCampaigns(): Promise<InstantlyCampaign[]> {
  try {
    const response = await fetch(`${INSTANTLY_API_BASE}/campaigns`, {
      method: 'GET',
      headers: getHeaders(),
    });

    if (!response.ok) {
      throw new Error(`Instantly API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    return data.data || data;
  } catch (error) {
    console.error('Error listing Instantly campaigns:', error);
    return [];
  }
}

/**
 * Add a lead to an Instantly campaign with personalized variables.
 */
export async function addLeadToCampaign(
  lead: Lead,
  campaignId: string,
  personalizedMessage?: { subject?: string; body?: string }
): Promise<boolean> {
  try {
    const instantlyLead: InstantlyLead = {
      email: lead.email,
      first_name: lead.firstName,
      last_name: lead.lastName,
      company_name: lead.company,
      personalization: personalizedMessage?.body,
      custom_variables: {
        title: lead.title,
        company: lead.company,
        signal_type: lead.signals.map(s => s.type).join(', '),
        lead_score: String(lead.score),
        ...(personalizedMessage?.subject && { custom_subject: personalizedMessage.subject }),
        ...(personalizedMessage?.body && { custom_body: personalizedMessage.body }),
        ...(lead.companyDomain && { company_domain: lead.companyDomain }),
        ...(lead.industry && { industry: lead.industry }),
      },
    };

    const response = await fetch(`${INSTANTLY_API_BASE}/leads`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        campaign_id: campaignId,
        leads: [instantlyLead],
        skip_if_in_campaign: true,
        skip_if_in_workspace: false,
      }),
    });

    if (!response.ok) {
      throw new Error(`Instantly API error: ${response.status} ${response.statusText}`);
    }

    console.log(`Added ${lead.email} to Instantly campaign ${campaignId}`);
    return true;
  } catch (error) {
    console.error(`Error adding lead to Instantly:`, error);
    return false;
  }
}

/**
 * Bulk add leads to an Instantly campaign.
 */
export async function bulkAddLeadsToCampaign(
  leads: Lead[],
  campaignId: string,
  personalizedMessages?: Map<string, { subject?: string; body?: string }>
): Promise<{ success: number; failed: number }> {
  console.log(`Adding ${leads.length} leads to Instantly campaign ${campaignId}...`);

  const instantlyLeads: InstantlyLead[] = leads.map(lead => {
    const msg = personalizedMessages?.get(lead.id);
    return {
      email: lead.email,
      first_name: lead.firstName,
      last_name: lead.lastName,
      company_name: lead.company,
      personalization: msg?.body,
      custom_variables: {
        title: lead.title,
        company: lead.company,
        signal_type: lead.signals.map(s => s.type).join(', '),
        lead_score: String(lead.score),
        ...(msg?.subject && { custom_subject: msg.subject }),
        ...(msg?.body && { custom_body: msg.body }),
      },
    };
  });

  try {
    const response = await fetch(`${INSTANTLY_API_BASE}/leads`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        campaign_id: campaignId,
        leads: instantlyLeads,
        skip_if_in_campaign: true,
      }),
    });

    if (!response.ok) {
      throw new Error(`Instantly API error: ${response.status} ${response.statusText}`);
    }

    console.log(`Bulk added ${leads.length} leads to Instantly`);
    return { success: leads.length, failed: 0 };
  } catch (error) {
    console.error('Error bulk adding leads to Instantly:', error);
    return { success: 0, failed: leads.length };
  }
}

/**
 * Get campaign analytics/status.
 */
export async function getCampaignAnalytics(campaignId: string): Promise<Record<string, any> | null> {
  try {
    const response = await fetch(`${INSTANTLY_API_BASE}/campaigns/${campaignId}/analytics`, {
      method: 'GET',
      headers: getHeaders(),
    });

    if (!response.ok) {
      throw new Error(`Instantly API error: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Error fetching Instantly analytics:', error);
    return null;
  }
}

/**
 * Pause a campaign.
 */
export async function pauseCampaign(campaignId: string): Promise<boolean> {
  try {
    const response = await fetch(`${INSTANTLY_API_BASE}/campaigns/${campaignId}/pause`, {
      method: 'POST',
      headers: getHeaders(),
    });

    return response.ok;
  } catch (error) {
    console.error('Error pausing Instantly campaign:', error);
    return false;
  }
}
