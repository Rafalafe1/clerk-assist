// Google Identity Platform email-link sign-in. Never log email addresses, links, or tokens.
import { OAuth2Client } from "google-auth-library";
import type { IapVerifier } from "./iap.js";

export const SESSION_COOKIE = "__Host-clerk_session";
const CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

export function permittedEmail(email: string, admins: Set<string>): boolean {
  const normalized = email.trim().toLowerCase();
  return /^[^@\s]+@northeastern\.edu$/.test(normalized) || admins.has(normalized);
}

export function firebaseVerifier(project: string, admins: Set<string>): IapVerifier {
  const client = new OAuth2Client();
  let keys: { expires: number; certs: Record<string, string> } | undefined;
  return async (token) => {
    try {
      if (!keys || Date.now() >= keys.expires) {
        const response = await fetch(CERTS_URL, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) return null;
        const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1] ?? 300);
        keys = { expires: Date.now() + Math.min(maxAge, 3600) * 1000, certs: await response.json() as Record<string, string> };
      }
      const header = JSON.parse(Buffer.from(token.split(".")[0] ?? "", "base64url").toString()) as { alg?: unknown };
      if (header.alg !== "RS256") return null;
      const ticket = await client.verifySignedJwtWithCertsAsync(token, keys.certs, project, [`https://securetoken.google.com/${project}`]);
      const payload = ticket.getPayload();
      if (!payload?.email_verified || typeof payload.email !== "string" || !permittedEmail(payload.email, admins)) return null;
      return payload.email;
    } catch { return null; }
  };
}

export function cookieToken(header: string | undefined): string | undefined {
  const pair = header?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  return pair?.slice(SESSION_COOKIE.length + 1);
}

export interface EmailLinkService {
  send(email: string): Promise<void>;
  complete(email: string, code: string): Promise<string>;
}

export function googleEmailLinks(apiKey: string, callback: string): EmailLinkService {
  const call = async (method: string, body: object): Promise<Record<string, unknown>> => {
    const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${method}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error("identity_request_failed");
    return await response.json() as Record<string, unknown>;
  };
  return {
    async send(email) { await call("sendOobCode", { requestType: "EMAIL_SIGNIN", email, continueUrl: callback, canHandleCodeInApp: true }); },
    async complete(email, code) {
      const result = await call("signInWithEmailLink", { email, oobCode: code });
      if (typeof result.idToken !== "string") throw new Error("identity_reply_invalid");
      return result.idToken;
    },
  };
}
