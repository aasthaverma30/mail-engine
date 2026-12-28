import { NextRequest, NextResponse } from "next/server";
import { Client } from "@microsoft/microsoft-graph-client";
import "isomorphic-fetch";
import { getEnv } from "@/server/env";
import { encryptSecret } from "@/server/crypto";
import { prisma } from "@/server/db";
import { MICROSOFT_OAUTH_SCOPES } from "@/server/mailbox/microsoft";
import { exchangeMicrosoftCode } from "@/server/mailbox/microsoftOAuth";

/** Step 2: Microsoft redirects back here with ?code=..., which we exchange
 * for tokens, fetch the signed-in user's address, and store a new ACTIVE
 * mailbox with the encrypted refresh token. */
export async function GET(req: NextRequest) {
  const env = getEnv();
  const code = req.nextUrl.searchParams.get("code");
  const error = req.nextUrl.searchParams.get("error_description");
  if (error) return NextResponse.json({ error }, { status: 400 });
  if (!code) return NextResponse.json({ error: "missing code" }, { status: 400 });

  const tokens = await exchangeMicrosoftCode(code, MICROSOFT_OAUTH_SCOPES);

  const client = Client.init({ authProvider: (done) => done(null, tokens.access_token) });
  const me = await client.api("/me").select("mail,userPrincipalName").get();
  const email: string | undefined = me.mail ?? me.userPrincipalName;
  if (!email) return NextResponse.json({ error: "could not read mailbox address" }, { status: 400 });

  const mailbox = await prisma.mailboxAccount.upsert({
    where: { email },
    create: {
      email,
      provider: "MICROSOFT",
      status: "ACTIVE",
      oauthRefreshTokenEnc: encryptSecret(tokens.refresh_token),
      oauthExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
    },
    update: {
      status: "ACTIVE",
      oauthRefreshTokenEnc: encryptSecret(tokens.refresh_token),
      oauthExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
    },
  });

  return NextResponse.redirect(new URL(`/mailboxes?connected=${mailbox.email}`, env.APP_BASE_URL));
}
