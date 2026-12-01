// Verifies the signed header Google Identity-Aware Proxy adds to every request.
// https://cloud.google.com/iap/docs/signed-headers-howto
// The public keys are fetched from Google (www.gstatic.com) and cached. Only used when AUTH_MODE=iap.
import { OAuth2Client } from "google-auth-library";

export const IAP_HEADER = "x-goog-iap-jwt-assertion";
const IAP_ISSUER = "https://cloud.google.com/iap";
const KEY_TTL_MS = 60 * 60 * 1000;

/** Returns the signed-in email, or null if the assertion is missing or invalid. */
export type IapVerifier = (assertion: string) => Promise<string | null>;

export function googleIapVerifier(audience: string): IapVerifier {
  const client = new OAuth2Client();
  let keys: { at: number; pubkeys: Awaited<ReturnType<OAuth2Client["getIapPublicKeysAsync"]>>["pubkeys"] } | null = null;
  return async (assertion) => {
    try {
      if (!keys || Date.now() - keys.at > KEY_TTL_MS) keys = { at: Date.now(), pubkeys: (await client.getIapPublicKeysAsync()).pubkeys };
      const ticket = await client.verifySignedJwtWithCertsAsync(assertion, keys.pubkeys, audience, [IAP_ISSUER]);
      const email = ticket.getPayload()?.email;
      return typeof email === "string" && email ? email : null;
    } catch {
      return null;
    }
  };
}
