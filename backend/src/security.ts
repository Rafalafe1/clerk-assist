// Security headers and request limits shared by the API and the web server.
import type { Request, Response } from "express";
import helmet from "helmet";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

/** Strict CSP: everything from this origin only. The frontend uses no inline scripts or inline styles. */
export function securityHeaders() {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: [],
      },
    },
    strictTransportSecurity: { maxAge: 63072000, includeSubDomains: true },
    referrerPolicy: { policy: "no-referrer" },
    frameguard: { action: "deny" },
    crossOriginEmbedderPolicy: false,
  });
}

function limiter(perMinute: number) {
  return rateLimit({
    windowMs: 60_000,
    limit: perMinute,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // Signed-in user first, so people behind one court network address do not share a limit.
    keyGenerator: (req: Request, res: Response) => {
      const email = (res.locals.user as { email?: string } | undefined)?.email;
      return email && email !== "demo" ? `u:${email}` : `ip:${ipKeyGenerator(req.ip ?? "unknown")}`;
    },
    handler: (_req, res) => void res.status(429).json({ error: "rate_limited", detail: "Too many requests. Wait a minute and try again." }),
  });
}

export interface RateLimits {
  perMinute: number;
  writesPerMinute: number;
}

export function rateLimiters({ perMinute, writesPerMinute }: RateLimits) {
  return { general: limiter(perMinute), writes: limiter(writesPerMinute) };
}
