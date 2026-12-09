"use client";

import { useCallback, useEffect, useState } from "react";

import { clearSupportCache } from "../../support-report/data/erpClient";
import { connect, envEndpoint, loadEmployeeCard, loadMyProfile, resolveEndpoint } from "./employeeApi";

/* Runs `load(conn, opts)` whenever the token (or opts) change. No token: idle,
   so a page that still binds the old props renders exactly as before. */
function useErpLoad(load, { url, token, enabled = true, ...opts }) {
  const [state, setState] = useState({ data: null, loading: false, error: "" });
  const [nonce, setNonce] = useState(0);
  const key = JSON.stringify(opts);

  useEffect(() => {
    if (!enabled || !String(token || "").trim()) {
      setState({ data: null, loading: false, error: "" });
      return undefined;
    }
    let live = true;
    setState((s) => ({ ...s, loading: true, error: "" }));
    (async () => {
      try {
        const data = await load(await connect({ url, token }), JSON.parse(key));
        if (live) setState({ data, loading: false, error: "" });
      } catch (e) {
        if (live) setState({ data: null, loading: false, error: e?.message || "Couldn't load from the ERP." });
      }
    })();
    return () => {
      live = false;
    };
  }, [load, url, token, enabled, key, nonce]);

  // Drops the cached reads too, so a reload really goes back to the ERP.
  const reload = useCallback(() => {
    clearSupportCache();
    setNonce((n) => n + 1);
  }, []);

  return { ...state, reload };
}

/* The card's fields for "self" or "manager". */
export const useEmployeeCard = ({ url, token, employee, who }) =>
  useErpLoad(loadEmployeeCard, { url, token, employee: employee || "", who: who || "self" });

/* The My Profile page's four sections. */
export const useMyProfile = ({ url, token, employee, enabled }) =>
  useErpLoad(loadMyProfile, { url, token, employee: employee || "", enabled });

/* The ERP URL to hand on to other parts (the claims tab): the bound one, else
   the app's own, which may need one round trip to our server. */
export function useErpEndpoint(url) {
  const given = String(url || "").trim() || envEndpoint();
  const [resolved, setResolved] = useState(given);
  useEffect(() => {
    if (given) {
      setResolved(given);
      return undefined;
    }
    let live = true;
    resolveEndpoint("").then((u) => live && setResolved(u), () => {});
    return () => {
      live = false;
    };
  }, [given]);
  return resolved;
}
