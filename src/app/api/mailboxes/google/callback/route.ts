import { NextRequest, NextResponse } from "next/server";
import { google } from "googleapis";
import { getEnv } from "@/server/env";
import { encryptSecret } from "@/server/crypto";
import { prisma } from "@/server/db";

/** Step 2: Google redirects back here with ?code=..., which we exchange for
 * tokens, fetch the connected address, and store a new ACTIVE mailbox. */
export async function GET(req: NextRequest) {
  const env = getEnv();
  const code = req.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.json({ error: "missing code" }, { status: 400 });

  const client = new google.auth.OAuth2(
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET,
    env.GOOGLE_REDIRECT_URI
  );
  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) {
    return NextResponse.json(
      {
        error:
          "Google did not return a refresh token. This mailbox may already be connected elsewhere — revoke access at https://myaccount.google.com/permissions and try again.",
      },
      { status: 400 }
    );
  }
  client.setCredentials(tokens);

  const oauth2 = google.oauth2({ version: "v2", auth: client });
  const { data: profile } = await oauth2.userinfo.get();
  if (!profile.email) return NextResponse.json({ error: "could not read email" }, { status: 400 });

  const mailbox = await prisma.mailboxAccount.upsert({
    where: { email: profile.email },
    create: {
      email: profile.email,
      provider: "GOOGLE",
      status: "ACTIVE",
      oauthRefreshTokenEnc: encryptSecret(tokens.refresh_token),
      oauthAccessTokenEnc: tokens.access_token ? encryptSecret(tokens.access_token) : null,
      oauthExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
    },
    update: {
      status: "ACTIVE",
      oauthRefreshTokenEnc: encryptSecret(tokens.refresh_token),
      oauthAccessTokenEnc: tokens.access_token ? encryptSecret(tokens.access_token) : null,
      oauthExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
    },
  });

  return NextResponse.redirect(new URL(`/mailboxes?connected=${mailbox.email}`, env.APP_BASE_URL));
}
