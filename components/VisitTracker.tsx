"use client";

import { useEffect } from "react";

/** Sends one anonymous view per browser session. Random id stored locally; no personal data. */
export default function VisitTracker() {
  useEffect(() => {
    try {
      if (sessionStorage.getItem("v_sent")) return;
      sessionStorage.setItem("v_sent", "1");
      let vid = localStorage.getItem("vid");
      if (!vid) { vid = crypto.randomUUID(); localStorage.setItem("vid", vid); }
      const utm = new URLSearchParams(location.search).get("utm_source") ?? "";
      fetch("/api/visit", {
        method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
        body: JSON.stringify({ vid, ref: document.referrer || undefined, utm: utm || undefined }),
      }).catch(() => {});
    } catch { /* storage blocked: skip */ }
  }, []);
  return null;
}
