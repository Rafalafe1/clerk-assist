import { useEffect, useRef, useState } from "react";
import { focusMainHeading } from "./a11y";
import { Accessibility } from "./Accessibility";
import { About } from "./About";
import { Filing } from "./Filing";
import { Home } from "./Home";
import { Queue } from "./Queue";
import { Upload } from "./Upload";
import { api, IS_DEMO } from "./api";
import { signedIn, useMe } from "./me";
import { DisplayMenu } from "./DisplayMenu";
import { Welcome, WELCOME_KEY } from "./Welcome";

type Route = { view: "home" } | { view: "queue" } | { view: "upload" } | { view: "accessibility" } | { view: "about" } | { view: "filing"; id: string };

// Plain #name hashes (#upload, #filing-SC-01) so links also work inside a hosted artifact.
function parseHash(h: string): Route {
  const m = /^#filing-(.+)$/.exec(h);
  if (m?.[1]) return { view: "filing", id: decodeURIComponent(m[1]) };
  if (h === "#upload") return { view: "upload" };
  if (h === "#queue") return { view: "queue" };
  if (h === "#accessibility") return { view: "accessibility" };
  if (h === "#about") return { view: "about" };
  return { view: "home" };
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  const [hosted, setHosted] = useState(false);
  const [maxUploadBytes, setMaxUploadBytes] = useState(4 * 1024 * 1024);
  const [ocr, setOcr] = useState(false);
  const [translation, setTranslation] = useState(false);
  const [healthLoaded, setHealthLoaded] = useState(IS_DEMO);
  const [welcome, setWelcome] = useState(() => { try { return localStorage.getItem(WELCOME_KEY) !== "seen"; } catch { return true; } });
  const me = useMe();
  const mainRef = useRef<HTMLElement>(null);
  const firstRoute = useRef(true);
  const routeKey = route.view === "filing" ? `filing-${route.id}` : route.view;
  // After navigation (not the first load), move focus to the new page's heading (WCAG 2.4.3).
  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    return focusMainHeading(mainRef.current);
  }, [routeKey]);
  useEffect(() => {
    if (IS_DEMO) return;
    api
      .health()
      .then((h) => {
        setHosted(!!h.hosted);
        setOcr(!!h.ocr);
        setTranslation(!!h.translation);
        if (h.max_upload_bytes) setMaxUploadBytes(h.max_upload_bytes);
      })
      .catch(() => {})
      .finally(() => setHealthLoaded(true));
  }, []);
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  return (
    <>
      {welcome && healthLoaded && <Welcome maxUploadBytes={maxUploadBytes} hosted={hosted} ocr={ocr} translation={translation} demo={IS_DEMO} onClose={() => { try { localStorage.setItem(WELCOME_KEY, "seen"); } catch { /* storage unavailable */ } setWelcome(false); }} />}
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          mainRef.current?.focus();
        }}
      >
        Skip to main content
      </a>
      <header className="top">
        <a className="brand" href="#home">
          Clerk Assist
        </a>
        <nav aria-label="Main">
          <a href="#home" aria-current={route.view === "home" ? "page" : undefined}>
            Home
          </a>
          <a href="#queue" aria-current={route.view === "queue" ? "page" : undefined}>
            Queue
          </a>
          <a href="#upload" aria-current={route.view === "upload" ? "page" : undefined}>
            Upload
          </a>
          <a href="#about" aria-current={route.view === "about" ? "page" : undefined}>About</a>
        </nav>
        <div className="top-end">
          {signedIn(me) && (
          <p className="signed-in small">
            Signed in as <strong>{me.email}</strong>
            {me.role === "admin" ? " (administrator)" : ""}
            {me.auth_mode === "email_link" && <> · <button type="button" className="link" onClick={() => void fetch("/api/session/logout", { method: "POST" }).then(() => location.replace("/"))}>Sign out</button></>}
          </p>
          )}
          <DisplayMenu />
        </div>
      </header>
      {IS_DEMO && (
        <p className="demo-banner" role="note">
          Demo with synthetic filings. Uploads are off. Your decisions stay in this browser.
        </p>
      )}
      {hosted && (
        <p className="hosted-banner" role="note">
          Shared test site. Synthetic filings only, no real filings or personal information. Data is temporary.
        </p>
      )}
      <main id="main" ref={mainRef} tabIndex={-1}>
        {route.view === "home" && <Home />}
        {route.view === "queue" && <Queue />}
        {route.view === "upload" && <Upload hosted={hosted} maxUploadBytes={maxUploadBytes} />}
        {route.view === "filing" && <Filing id={route.id} />}
        {route.view === "accessibility" && <Accessibility />}
        {route.view === "about" && <About />}
      </main>
      <footer className="site-footer">
        <a href="#about" aria-current={route.view === "about" ? "page" : undefined}>About</a>
        <a href="#accessibility">Accessibility</a>
        <button type="button" className="link" onClick={() => setWelcome(true)}>Directions and disclaimer</button>
        <span className="muted">Legal information, not legal advice. The clerk makes every decision.</span>
      </footer>
    </>
  );
}
