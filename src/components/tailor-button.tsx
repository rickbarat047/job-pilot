"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { gatedActionError } from "@/lib/auth-pages";

export function TailorButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    setLoading(true);
    setError("");
    const response = await fetch(`/api/jobs/${jobId}/tailor`, { method: "POST" });
    const data = await response.json().catch(() => ({}));
    setLoading(false);
    if (!response.ok) {
      setError(gatedActionError(data, "Unable to tailor."));
      return;
    }
    router.push(`/applications/${data.applicationId}`);
    router.refresh();
  }
  return (
    <div>
      <Button className="w-full" onClick={run} disabled={loading}>{loading ? "Tailoring…" : "Tailor application"}</Button>
      {error ? <p role="alert" className="mt-2 text-xs text-destructive">{error}</p> : null}
    </div>
  );
}


