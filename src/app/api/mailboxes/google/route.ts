import { NextResponse } from "next/server";
import { google } from "googleapis";
import { getEnv } from "@/server/env";
import { GOOGLE_OAUTH_SCOPES } from "@/server/mailbox/google";

/** Step 1 of connecting a Gmail mailbox: redirect to Google's consent screen.
 * Requires GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI to be set — see .env.example
 * for the exact Cloud Console setup steps. */
export async function GET() {
  const env = getEnv();
  if (!env.GOOGLE_CLIENT_ID) {
    return NextResponse.json(
      { error: "GOOGLE_CLIENT_ID is not configured. See .env.example for setup steps." },
      { status: 503 }
    );
  }
  const client = new google.auth.OAuth2(
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET,
    env.GOOGLE_REDIRECT_URI
  );
  const url = client.generateAuthUrl({
    access_type: "offline", // required to get a refresh_token back
    prompt: "consent", // forces refresh_token on every connect, not just the first
    scope: GOOGLE_OAUTH_SCOPES,
  });
  return NextResponse.redirect(url);
}
