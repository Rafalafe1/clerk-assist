// Security headers and request limits shared by the API and the web server.
import type { NextFunction, Request, Response } from "express";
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

// Modest public-demo filtering: known automated-agent identifiers and per-IP limits.
// Agent headers can be spoofed, so this is not identity verification or comprehensive bot detection.
export function publicDemoGuard(perMinute = 120, writesPerMinute = 12) {
  const limit = rateLimiters({ perMinute, writesPerMinute });
  return (req: Request, res: Response, next: NextFunction) => {
    const agent = req.get("user-agent") ?? "";
    if (/(?:bot|crawler|spider|slurp|sqlmap|nikto|masscan|zgrab|nmap)/i.test(agent)) return void res.status(403).send("Automated traffic is not allowed.");
    limit.general(req, res, (error?: unknown) => {
      if (error) return next(error);
      if (req.method === "GET" || req.method === "HEAD") return next();
      limit.writes(req, res, next);
    });
  };
}
