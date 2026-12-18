"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { analytics } from "@/lib/analytics";
import { gatedActionError } from "@/lib/auth-pages";

export function RunDiscoveryButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/discovery/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(gatedActionError(data, "Unable to run discovery. Please try again."));
        return;
      }
      analytics.discoveryRun(data?.discovery?.fetched ?? 0);
      router.refresh();
    } catch {
      setError("Unable to run discovery. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div>
      <Button onClick={run} disabled={loading}>{loading ? "Running…" : "Run discovery"}</Button>
      {error ? <p role="alert" className="mt-2 max-w-sm text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
