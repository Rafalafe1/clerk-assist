// Attaches res.locals.user to every /api request, or answers 401/403.
// iap: the IAP signed header must verify. dev: fixed local user (X-Dev-User may override, dev only). off: anonymous demo user.
import type { NextFunction, Request, Response } from "express";
import { log } from "../log.js";
import { IAP_HEADER, type IapVerifier } from "./iap.js";
import { cookieToken } from "./email-link.js";
import { DEMO_USER, userFor, type User } from "./user.js";

export type AuthMode = "iap" | "dev" | "off" | "email_link";

export interface AuthOptions {
  mode: AuthMode;
  admins: Set<string>;
  devEmail: string;
  /** Required when mode is "iap". Missing means fail closed. */
  verifyIap?: IapVerifier;
  verifyEmailToken?: IapVerifier;
}

export const DEV_USER_HEADER = "x-dev-user";

export function currentUser(res: Response): User {
  const u = res.locals.user as User | undefined;
  if (!u) throw new Error("auth middleware did not run");
  return u;
}

export function authenticate(opts: AuthOptions) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (opts.mode === "off") {
        res.locals.user = DEMO_USER;
        return next();
      }
      if (opts.mode === "dev") {
        const override = req.get(DEV_USER_HEADER);
        res.locals.user = userFor(override || opts.devEmail, opts.admins);
        return next();
      }
      if (opts.mode === "email_link") {
        if (!opts.verifyEmailToken) return void res.status(503).json({ error: "auth_not_configured" });
        const token = cookieToken(req.get("cookie"));
        const email = token ? await opts.verifyEmailToken(token) : null;
        if (!email) return void res.status(401).json({ error: "not_signed_in", detail: "Sign in to use Clerk Assist." });
        res.locals.user = userFor(email, opts.admins);
        return next();
      }
      if (!opts.verifyIap) {
        log("auth_misconfigured", { code: "no_iap_audience" });
        return void res.status(503).json({ error: "auth_not_configured", detail: "Sign-in is not set up on this server." });
      }
      const assertion = req.get(IAP_HEADER);
      const email = assertion ? await opts.verifyIap(assertion) : null;
      if (!email) {
        log("auth_denied", { code: assertion ? "invalid_assertion" : "missing_assertion" });
        return void res.status(401).json({ error: "not_signed_in", detail: "Sign in to use Clerk Assist." });
      }
      res.locals.user = userFor(email, opts.admins);
      next();
    } catch (e) {
      next(e);
    }
  };
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  void req;
  if (currentUser(res).role !== "admin") {
    log("auth_denied", { code: "not_admin" });
    return void res.status(403).json({ error: "admin_only", detail: "Only an administrator can change settings." });
  }
  next();
}
