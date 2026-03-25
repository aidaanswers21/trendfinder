import dotenv from 'dotenv';
import { Lead, ClayEnrichmentData, ClayTableRow } from '../types';

dotenv.config();

const CLAY_API_BASE = 'https://api.clay.com/v3/sources';

function getHeaders(): Record<string, string> {
  return {
    'Authorization': `Bearer ${process.env.CLAY_API_KEY}`,
    'Content-Type': 'application/json',
  };
}

/**
 * Add a lead to a Clay table for enrichment via webhook trigger.
 */
export async function addLeadToClayTable(lead: Lead, tableId?: string): Promise<ClayTableRow | null> {
  const targetTable = tableId || process.env.CLAY_TABLE_ID;
  if (!targetTable) {
    console.error('Clay table ID not configured');
    return null;
  }

  try {
    const response = await fetch(`${CLAY_API_BASE}/webhook/${targetTable}`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        first_name: lead.firstName,
        last_name: lead.lastName,
        email: lead.email,
        company: lead.company,
        company_domain: lead.companyDomain,
        linkedin_url: lead.linkedinUrl,
        title: lead.title,
        phone: lead.phone,
        signals: lead.signals.map(s => s.type).join(', '),
        lead_score: lead.score,
      }),
    });

    if (!response.ok) {
      throw new Error(`Clay API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log(`Added lead ${lead.email} to Clay table ${targetTable}`);
    return data;
  } catch (error) {
    console.error('Error adding lead to Clay:', error);
    return null;
  }
}

/**
 * Fetch enrichment data from Clay for a given lead (via table row).
 */
export async function getClayEnrichment(rowId: string, tableId?: string): Promise<ClayEnrichmentData | null> {
  const targetTable = tableId || process.env.CLAY_TABLE_ID;
  if (!targetTable) {
    console.error('Clay table ID not configured');
    return null;
  }

  try {
    const response = await fetch(`https://api.clay.com/v3/tables/${targetTable}/rows/${rowId}`, {
      method: 'GET',
      headers: getHeaders(),
    });

    if (!response.ok) {
      throw new Error(`Clay API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    const fields = data.fields || data;

    return {
      companyDescription: fields.company_description,
      companyFunding: fields.company_funding,
      companyHeadcount: fields.company_headcount ? parseInt(fields.company_headcount) : undefined,
      companyTechStack: fields.tech_stack ? fields.tech_stack.split(',').map((t: string) => t.trim()) : undefined,
      recentNews: fields.recent_news ? [fields.recent_news] : undefined,
      socialProfiles: {
        linkedin: fields.linkedin_url,
        twitter: fields.twitter_url,
      },
      customFields: fields,
    };
  } catch (error) {
    console.error('Error fetching Clay enrichment:', error);
    return null;
  }
}

/**
 * Enrich a lead by pushing to Clay and polling for enrichment results.
 * Clay enrichments run asynchronously, so we add the lead and return a reference.
 */
export async function enrichLead(lead: Lead): Promise<Lead> {
  const row = await addLeadToClayTable(lead);

  if (row) {
    // In production, you'd poll or use a Clay webhook callback.
    // For now, we mark the lead as enriched with the row reference.
    lead.enrichmentData = {
      customFields: { clayRowId: row.id },
    };
    lead.status = 'enriched';
    console.log(`Lead ${lead.email} sent to Clay for enrichment`);
  }

  return lead;
}

/**
 * Bulk add leads to Clay table.
 */
export async function bulkAddLeadsToClay(leads: Lead[], tableId?: string): Promise<void> {
  console.log(`Adding ${leads.length} leads to Clay for enrichment...`);

  for (const lead of leads) {
    await addLeadToClayTable(lead, tableId);
    // Small delay to respect rate limits
    await new Promise(resolve => setTimeout(resolve, 200));
  }

  console.log(`Finished adding ${leads.length} leads to Clay`);
}
