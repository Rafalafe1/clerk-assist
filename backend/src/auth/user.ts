// Who is making a request, and what they may do. Pure helpers only.

export type Role = "admin" | "clerk";

export interface User {
  email: string;
  role: Role;
}

/** Parse ADMIN_EMAILS ("a@x.gov, b@x.gov") into a lowercase set. */
export function parseAdmins(raw: string): Set<string> {
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function userFor(email: string, admins: Set<string>): User {
  const e = email.trim().toLowerCase();
  return { email: e, role: admins.has(e) ? "admin" : "clerk" };
}

/** Anonymous visitor on the public demo. Never an admin. */
export const DEMO_USER: User = { email: "demo", role: "clerk" };
