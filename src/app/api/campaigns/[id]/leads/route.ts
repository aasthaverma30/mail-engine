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

// Maps common header variants (Apollo, HubSpot, generic CRM exports, etc.) to
// our canonical field names, so a raw export can be uploaded as-is instead of
// requiring the user to rename columns first. Keyed by the header lowercased
// with all non-alphanumeric characters stripped.
const HEADER_ALIASES: Record<string, string> = {
  email: "email",
  emailaddress: "email",
  firstname: "firstName",
  first: "firstName",
  lastname: "lastName",
  last: "lastName",
  company: "company",
  companyname: "company",
  companynameforemails: "company",
  account: "company",
  title: "title",
  jobtitle: "title",
  website: "website",
  companywebsite: "website",
  linkedin: "linkedin",
  linkedinurl: "linkedin",
  personlinkedinurl: "linkedin",
  phone: "phone",
  phonenumber: "phone",
  workdirectphone: "phone",
  mobilephone: "phone",
  directphone: "phone",
};

function normalizeHeaderKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function remapRow(row: Record<string, string | undefined>): CsvRow {
  const mapped: CsvRow = {};
  for (const [header, value] of Object.entries(row)) {
    const canonical = HEADER_ALIASES[normalizeHeaderKey(header)];
    if (canonical) {
      // First matching column wins so we don't clobber an exact-name column
      // (e.g. "firstName") with a looser alias column that appears later.
      if (mapped[canonical] === undefined || mapped[canonical] === "") {
        mapped[canonical] = value;
      }
    } else {
      mapped[header] = value;
    }
  }
  return mapped;
}

/**
 * Bulk-import leads into a campaign from a CSV body. Canonical headers:
 * email,firstName,lastName,company,title,website,linkedin,phone — common
 * variants from other tools (Apollo's "First Name", "Person Linkedin Url",
 * etc.) are auto-mapped to these. Any remaining extra columns are kept as
 * personalization-token custom fields. There is no lead database here (see
 * the Lead Finder note in the project README) — leads come from wherever you
 * already source them (export from your CRM, a list-building tool, manual
 * entry) and get imported as CSV.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: campaignId } = await params;
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return NextResponse.json({ error: "campaign not found" }, { status: 404 });

  const csvText = await req.text();
  if (!csvText.trim()) return NextResponse.json({ error: "empty body" }, { status: 400 });

  let rawRows: Record<string, string | undefined>[];
  try {
    rawRows = parse(csvText, { columns: true, skip_empty_lines: true, trim: true });
  } catch (err) {
    return NextResponse.json(
      { error: `could not parse CSV: ${err instanceof Error ? err.message : String(err)}` },
      { status: 400 }
    );
  }
  const rows = rawRows.map(remapRow);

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
