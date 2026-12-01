// Who is signed in. Fetched once per page load and shared.
import { useEffect, useState } from "react";
import { api, type Me } from "./api";

let pending: Promise<Me | null> | null = null;

function loadMe(): Promise<Me | null> {
  pending ??= api.me().catch(() => null);
  return pending;
}

/** null while loading, or when the server could not say (for example, not signed in). */
export function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let live = true;
    void loadMe().then((m) => live && setMe(m));
    return () => {
      live = false;
    };
  }, []);
  return me;
}

/** True when the server records the signed-in user, so the clerk does not type a name. */
export function signedIn(me: Me | null): me is Me {
  return !!me && me.auth_mode !== "off";
}
