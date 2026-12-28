import { getEnv } from "../env";

/**
 * Raw OAuth2 token-endpoint calls for Microsoft Entra ID, used instead of
 * @azure/msal-node's ConfidentialClientApplication: msal-node deliberately
 * keeps refresh tokens inside its own internal token cache and never returns
 * them from acquireTokenByCode, which makes storing our own per-mailbox
 * refresh token (so the worker process can call acquireTokenByRefreshToken
 * later, with no shared in-memory cache across processes) awkward. Talking
 * to the v2.0 token endpoint directly gives us the refresh_token in plain
 * JSON, same as Google's flow.
 */

export interface MicrosoftTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

function tokenEndpoint(tenantId: string): string {
  return `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
}

export function buildMicrosoftAuthorizeUrl(scopes: string[]): string {
  const env = getEnv();
  const url = new URL(`https://login.microsoftonline.com/${env.MICROSOFT_TENANT_ID}/oauth2/v2.0/authorize`);
  url.searchParams.set("client_id", env.MICROSOFT_CLIENT_ID);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", env.MICROSOFT_REDIRECT_URI);
  url.searchParams.set("response_mode", "query");
  url.searchParams.set("scope", scopes.join(" "));
  url.searchParams.set("prompt", "consent"); // forces a refresh_token on every connect
  return url.toString();
}

export async function exchangeMicrosoftCode(code: string, scopes: string[]): Promise<MicrosoftTokens> {
  const env = getEnv();
  const body = new URLSearchParams({
    client_id: env.MICROSOFT_CLIENT_ID,
    client_secret: env.MICROSOFT_CLIENT_SECRET,
    grant_type: "authorization_code",
    code,
    redirect_uri: env.MICROSOFT_REDIRECT_URI,
    scope: scopes.join(" "),
  });
  const res = await fetch(tokenEndpoint(env.MICROSOFT_TENANT_ID), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) throw new Error(`Microsoft token exchange failed: ${await res.text()}`);
  return res.json();
}

export async function refreshMicrosoftAccessToken(
  refreshToken: string,
  scopes: string[]
): Promise<MicrosoftTokens> {
  const env = getEnv();
  const body = new URLSearchParams({
    client_id: env.MICROSOFT_CLIENT_ID,
    client_secret: env.MICROSOFT_CLIENT_SECRET,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    scope: scopes.join(" "),
  });
  const res = await fetch(tokenEndpoint(env.MICROSOFT_TENANT_ID), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) throw new Error(`Microsoft token refresh failed: ${await res.text()}`);
  return res.json();
}
