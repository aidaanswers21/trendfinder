import dotenv from 'dotenv';
import { Lead, GHLContact, GHLOpportunity } from '../types';

dotenv.config();

const GHL_API_BASE = 'https://services.leadconnectorhq.com';

function getHeaders(): Record<string, string> {
  return {
    'Authorization': `Bearer ${process.env.GHL_API_KEY}`,
    'Content-Type': 'application/json',
    'Version': '2021-07-28',
  };
}

// ---- Contact Management ----

/**
 * Create or update a contact in GoHighLevel.
 */
export async function upsertContact(lead: Lead): Promise<GHLContact | null> {
  try {
    const contactPayload: GHLContact = {
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      phone: lead.phone,
      companyName: lead.company,
      tags: [
        'ai-sdr',
        ...lead.signals.map(s => `signal:${s.type}`),
        ...(lead.tags || []),
      ],
      customFields: {
        lead_score: String(lead.score),
        linkedin_url: lead.linkedinUrl || '',
        title: lead.title,
        industry: lead.industry || '',
        company_size: lead.companySize || '',
        signal_types: lead.signals.map(s => s.type).join(', '),
      },
      source: 'AI SDR',
    };

    // Try to find existing contact first
    const existing = await findContactByEmail(lead.email);

    if (existing?.id) {
      // Update existing contact
      const response = await fetch(`${GHL_API_BASE}/contacts/${existing.id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(contactPayload),
      });

      if (!response.ok) {
        throw new Error(`GHL API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      console.log(`Updated contact ${lead.email} in GHL`);
      return data.contact;
    } else {
      // Create new contact
      const response = await fetch(`${GHL_API_BASE}/contacts/`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          ...contactPayload,
          locationId: process.env.GHL_LOCATION_ID,
        }),
      });

      if (!response.ok) {
        throw new Error(`GHL API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      console.log(`Created contact ${lead.email} in GHL`);
      return data.contact;
    }
  } catch (error) {
    console.error('Error upserting GHL contact:', error);
    return null;
  }
}

/**
 * Find a contact by email.
 */
export async function findContactByEmail(email: string): Promise<GHLContact | null> {
  try {
    const locationId = process.env.GHL_LOCATION_ID;
    const response = await fetch(
      `${GHL_API_BASE}/contacts/search/duplicate?locationId=${locationId}&email=${encodeURIComponent(email)}`,
      {
        method: 'GET',
        headers: getHeaders(),
      }
    );

    if (!response.ok) return null;

    const data = await response.json();
    return data.contact || null;
  } catch (error) {
    console.error('Error finding GHL contact:', error);
    return null;
  }
}

// ---- Opportunity / Pipeline Management ----

/**
 * Create an opportunity in the GHL pipeline for a lead.
 */
export async function createOpportunity(
  lead: Lead,
  contactId: string,
  pipelineId?: string,
  stageId?: string
): Promise<GHLOpportunity | null> {
  try {
    const pipeline = pipelineId || process.env.GHL_PIPELINE_ID;
    const stage = stageId || process.env.GHL_FIRST_STAGE_ID;

    if (!pipeline || !stage) {
      console.error('GHL pipeline or stage ID not configured');
      return null;
    }

    const response = await fetch(`${GHL_API_BASE}/opportunities/`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        pipelineId: pipeline,
        stageId: stage,
        contactId: contactId,
        name: `${lead.firstName} ${lead.lastName} - ${lead.company}`,
        status: 'open',
        locationId: process.env.GHL_LOCATION_ID,
        assignedTo: process.env.GHL_ASSIGNED_TO,
      }),
    });

    if (!response.ok) {
      throw new Error(`GHL API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log(`Created opportunity for ${lead.email} in GHL pipeline`);
    return data.opportunity;
  } catch (error) {
    console.error('Error creating GHL opportunity:', error);
    return null;
  }
}

// ---- SMS ----

/**
 * Send an SMS message via GHL.
 */
export async function sendSMS(contactId: string, message: string): Promise<boolean> {
  try {
    const response = await fetch(`${GHL_API_BASE}/conversations/messages`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        type: 'SMS',
        contactId,
        message,
      }),
    });

    if (!response.ok) {
      throw new Error(`GHL SMS error: ${response.status} ${response.statusText}`);
    }

    console.log(`Sent SMS to contact ${contactId}`);
    return true;
  } catch (error) {
    console.error('Error sending GHL SMS:', error);
    return false;
  }
}

// ---- Workflows ----

/**
 * Add a contact to a GHL workflow (automation).
 */
export async function addToWorkflow(contactId: string, workflowId: string): Promise<boolean> {
  try {
    const response = await fetch(`${GHL_API_BASE}/contacts/${contactId}/workflow/${workflowId}`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        eventStartTime: new Date().toISOString(),
      }),
    });

    if (!response.ok) {
      throw new Error(`GHL workflow error: ${response.status} ${response.statusText}`);
    }

    console.log(`Added contact ${contactId} to GHL workflow ${workflowId}`);
    return true;
  } catch (error) {
    console.error('Error adding to GHL workflow:', error);
    return false;
  }
}

/**
 * Sync a lead to GHL: create/update contact + create opportunity.
 */
export async function syncLeadToGHL(lead: Lead): Promise<{ contactId?: string; opportunityId?: string }> {
  const contact = await upsertContact(lead);
  if (!contact?.id) return {};

  const opportunity = await createOpportunity(lead, contact.id);
  return {
    contactId: contact.id,
    opportunityId: opportunity?.id,
  };
}
