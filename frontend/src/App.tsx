import { useEffect, useState } from "react";
import { About } from "./About";
import { Filing } from "./Filing";
import { Home } from "./Home";
import { Queue } from "./Queue";
import { Upload } from "./Upload";
import { api, IS_DEMO } from "./api";

type Route = { view: "home" } | { view: "queue" } | { view: "upload" } | { view: "about" } | { view: "filing"; id: string };

// Plain #name hashes (#upload, #filing-SC-01) so links also work inside a hosted artifact.
function parseHash(h: string): Route {
  const m = /^#filing-(.+)$/.exec(h);
  if (m?.[1]) return { view: "filing", id: decodeURIComponent(m[1]) };
  if (h === "#upload") return { view: "upload" };
  if (h === "#about") return { view: "about" };
  if (h === "#queue") return { view: "queue" };
  return { view: "home" };
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  const [hosted, setHosted] = useState(false);
  useEffect(() => {
    if (IS_DEMO) return;
    api
      .health()
      .then((h) => setHosted(!!h.hosted))
      .catch(() => {});
  }, []);
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  return (
    <>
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
        <p className="tagline">Legal information for clerk review. The clerk makes every decision.</p>
      </header>
      {IS_DEMO && (
        <p className="demo-banner" role="note">
          Hosted demo with synthetic test filings. Read-only snapshot: uploads are off, and status changes stay in your browser.
        </p>
      )}
      {hosted && (
        <p className="hosted-banner" role="note">
          Shared test site. Use synthetic test filings only. Do not upload real filings or personal information. Data resets when the site restarts.
        </p>
      )}
      <main>
        {route.view === "about" && <About />}
        {route.view === "home" && <Home />}
        {route.view === "queue" && <Queue />}
        {route.view === "upload" && <Upload hosted={hosted} />}
        {route.view === "filing" && <Filing id={route.id} />}
      </main>
    </>
  );
}
