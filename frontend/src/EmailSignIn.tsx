import { useEffect, useState, type ReactNode } from "react";

const EMAIL_KEY = "clerk-assist.signin-email";

export function EmailSignIn({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "login" | "ready">("loading");
  const [email, setEmail] = useState(() => { try { return sessionStorage.getItem(EMAIL_KEY) ?? ""; } catch { return ""; } });
  const [code, setCode] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const actionCode = params.get("oobCode");
    if (actionCode && params.get("mode") === "signIn") {
      setCode(actionCode);
      history.replaceState(null, "", location.pathname + location.hash);
    }
    void fetch("/api/session/mode").then((r) => r.json()).then(async (result: { email_link?: boolean }) => {
      if (!result.email_link) return setState("ready");
      const me = await fetch("/api/me");
      setState(me.ok ? "ready" : "login");
    }).catch(() => setState("login"));
  }, []);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const address = email.trim().toLowerCase();
      const response = await fetch(code ? "/api/session/complete" : "/api/session/send", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(code ? { email: address, code } : { email: address }),
      });
      if (!response.ok) throw new Error("failed");
      if (code) { try { sessionStorage.removeItem(EMAIL_KEY); } catch { /* ignore */ } location.replace("/"); }
      else { try { sessionStorage.setItem(EMAIL_KEY, address); } catch { /* ignore */ } setMessage("Check your email for a sign-in link. Open it to continue."); }
    } catch { setMessage(code ? "The sign-in link could not be used. Check your email address or request a new link." : "Could not send a link. Check your email address and try again."); }
    finally { setBusy(false); }
  };
  if (state === "ready") return <>{children}</>;
  if (state === "loading") return <main><p role="status">Checking sign-in…</p></main>;
  return <main><h1>Sign in to Clerk Assist</h1><p>Use your Northeastern email address. A sign-in link will be sent to your inbox.</p>
    <form onSubmit={(e) => void submit(e)}>
      <label htmlFor="signin-email">Email address</label>{" "}
      <input id="signin-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />{" "}
      <button type="submit" disabled={busy}>{busy ? "Please wait…" : code ? "Complete sign-in" : "Send sign-in link"}</button>
    </form>
    {code && <button type="button" className="link" onClick={() => setCode(null)}>Request a new link</button>}
    {message && <p role="status">{message}</p>}
    <p>Shared test site. Synthetic filings only.</p>
  </main>;
}
