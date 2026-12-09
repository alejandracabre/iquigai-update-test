"use client";

import { useEffect } from "react";

export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/crm/sw.js", { scope: "/crm/" }).catch(() => undefined);
  }, []);
  return null;
}
