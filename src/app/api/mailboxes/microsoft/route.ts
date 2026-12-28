import { NextResponse } from "next/server";
import { getEnv } from "@/server/env";
import { MICROSOFT_OAUTH_SCOPES } from "@/server/mailbox/microsoft";
import { buildMicrosoftAuthorizeUrl } from "@/server/mailbox/microsoftOAuth";

/** Step 1 of connecting an Outlook/Office 365 mailbox: redirect to Microsoft's
 * consent screen. Requires an Azure AD app registration — see .env.example. */
export async function GET() {
  const env = getEnv();
  if (!env.MICROSOFT_CLIENT_ID) {
    return NextResponse.json(
      { error: "MICROSOFT_CLIENT_ID is not configured. See .env.example for setup steps." },
      { status: 503 }
    );
  }
  return NextResponse.redirect(buildMicrosoftAuthorizeUrl(MICROSOFT_OAUTH_SCOPES));
}
