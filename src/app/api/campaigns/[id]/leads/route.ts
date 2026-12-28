import { NextRequest, NextResponse } from "next/server";
import { parse } from "csv-parse/sync";
import { prisma } from "@/server/db";

interface CsvRow {
  email?: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  title?: string;
  website?: string;
  linkedin?: string;
  phone?: string;
  [key: string]: string | undefined;
}

const KNOWN_FIELDS = ["email", "firstName", "lastName", "company", "title", "website", "linkedin", "phone"];

/**
 * Bulk-import leads into a campaign from a CSV body. Expected headers:
 * email,firstName,lastName,company,title,website,linkedin,phone — any extra
 * columns are kept as personalization-token custom fields. There is no lead
 * database here (see the Lead Finder note in the project README) — leads
 * come from wherever you already source them (export from your CRM, a
 * list-building tool, manual entry) and get imported as CSV.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: campaignId } = await params;
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return NextResponse.json({ error: "campaign not found" }, { status: 404 });

  const csvText = await req.text();
  if (!csvText.trim()) return NextResponse.json({ error: "empty body" }, { status: 400 });

  let rows: CsvRow[];
  try {
    rows = parse(csvText, { columns: true, skip_empty_lines: true, trim: true });
  } catch (err) {
    return NextResponse.json(
      { error: `could not parse CSV: ${err instanceof Error ? err.message : String(err)}` },
      { status: 400 }
    );
  }

  let imported = 0;
  let skipped = 0;
  for (const row of rows) {
    if (!row.email || !row.email.includes("@")) {
      skipped += 1;
      continue;
    }
    const customFields = Object.fromEntries(
      Object.entries(row).filter(([key, value]) => !KNOWN_FIELDS.includes(key) && value)
    );

    const lead = await prisma.lead.upsert({
      where: { email: row.email },
      create: {
        email: row.email,
        firstName: row.firstName,
        lastName: row.lastName,
        company: row.company,
        title: row.title,
        website: row.website,
        linkedin: row.linkedin,
        phone: row.phone,
        customFields,
      },
      update: {}, // don't clobber existing lead data on re-import; just link it below
    });

    await prisma.campaignLead.upsert({
      where: { campaignId_leadId: { campaignId, leadId: lead.id } },
      create: { campaignId, leadId: lead.id, nextSendAt: campaign.status === "ACTIVE" ? new Date() : null },
      update: {},
    });
    imported += 1;
  }

  return NextResponse.json({ imported, skipped, total: rows.length });
}
