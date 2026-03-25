import dotenv from 'dotenv';
import { Lead, HeyReachCampaign, HeyReachLead } from '../types';

dotenv.config();

const HEYREACH_API_BASE = 'https://api.heyreach.io/api/v1';

function getHeaders(): Record<string, string> {
  return {
    'X-API-KEY': process.env.HEYREACH_API_KEY || '',
    'Content-Type': 'application/json',
  };
}

/**
 * List all campaigns in HeyReach.
 */
export async function listCampaigns(): Promise<HeyReachCampaign[]> {
  try {
    const response = await fetch(`${HEYREACH_API_BASE}/campaigns`, {
      method: 'GET',
      headers: getHeaders(),
    });

    if (!response.ok) {
      throw new Error(`HeyReach API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    return data.data || data;
  } catch (error) {
    console.error('Error listing HeyReach campaigns:', error);
    return [];
  }
}

/**
 * Add a lead to a HeyReach LinkedIn campaign.
 */
export async function addLeadToCampaign(
  lead: Lead,
  campaignId: string,
  personalNote?: string
): Promise<boolean> {
  if (!lead.linkedinUrl) {
    console.warn(`Lead ${lead.email} has no LinkedIn URL, skipping HeyReach`);
    return false;
  }

  try {
    const heyreachLead: HeyReachLead = {
      linkedinUrl: lead.linkedinUrl,
      firstName: lead.firstName,
      lastName: lead.lastName,
      companyName: lead.company,
      title: lead.title,
      personalNote: personalNote,
    };

    const response = await fetch(`${HEYREACH_API_BASE}/campaigns/${campaignId}/leads`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        leads: [heyreachLead],
      }),
    });

    if (!response.ok) {
      throw new Error(`HeyReach API error: ${response.status} ${response.statusText}`);
    }

    console.log(`Added ${lead.linkedinUrl} to HeyReach campaign ${campaignId}`);
    return true;
  } catch (error) {
    console.error('Error adding lead to HeyReach:', error);
    return false;
  }
}

/**
 * Bulk add leads to a HeyReach campaign.
 */
export async function bulkAddLeadsToCampaign(
  leads: Lead[],
  campaignId: string,
  personalNotes?: Map<string, string>
): Promise<{ success: number; skipped: number; failed: number }> {
  const linkedInLeads = leads.filter(l => l.linkedinUrl);
  const skipped = leads.length - linkedInLeads.length;

  if (skipped > 0) {
    console.warn(`Skipping ${skipped} leads without LinkedIn URLs`);
  }

  const heyreachLeads: HeyReachLead[] = linkedInLeads.map(lead => ({
    linkedinUrl: lead.linkedinUrl!,
    firstName: lead.firstName,
    lastName: lead.lastName,
    companyName: lead.company,
    title: lead.title,
    personalNote: personalNotes?.get(lead.id),
  }));

  try {
    const response = await fetch(`${HEYREACH_API_BASE}/campaigns/${campaignId}/leads`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ leads: heyreachLeads }),
    });

    if (!response.ok) {
      throw new Error(`HeyReach API error: ${response.status} ${response.statusText}`);
    }

    console.log(`Bulk added ${linkedInLeads.length} leads to HeyReach`);
    return { success: linkedInLeads.length, skipped, failed: 0 };
  } catch (error) {
    console.error('Error bulk adding leads to HeyReach:', error);
    return { success: 0, skipped, failed: linkedInLeads.length };
  }
}

/**
 * Get campaign analytics.
 */
export async function getCampaignAnalytics(campaignId: string): Promise<Record<string, any> | null> {
  try {
    const response = await fetch(`${HEYREACH_API_BASE}/campaigns/${campaignId}/analytics`, {
      method: 'GET',
      headers: getHeaders(),
    });

    if (!response.ok) {
      throw new Error(`HeyReach API error: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Error fetching HeyReach analytics:', error);
    return null;
  }
}

/**
 * Pause a campaign.
 */
export async function pauseCampaign(campaignId: string): Promise<boolean> {
  try {
    const response = await fetch(`${HEYREACH_API_BASE}/campaigns/${campaignId}/pause`, {
      method: 'POST',
      headers: getHeaders(),
    });

    return response.ok;
  } catch (error) {
    console.error('Error pausing HeyReach campaign:', error);
    return false;
  }
}
