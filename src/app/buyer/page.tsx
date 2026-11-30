"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api-client";
import { Button, Card, ErrorNote, PageHeader, Spinner, StatusBadge } from "@/components/ui";

interface Rfq {
  id: string;
  status: string;
  specCard: Record<string, unknown>;
  createdAt: string;
}

export default function BuyerDashboard() {
  const router = useRouter();
  const [rfqs, setRfqs] = useState<Rfq[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function load() {
    try {
      setRfqs(await api.get<Rfq[]>("/api/rfqs"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load your RFQs.");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function createRfq() {
    setCreating(true);
    setError(null);
    try {
      const rfq = await api.post<Rfq>("/api/rfqs");
      router.push(`/buyer/rfqs/${rfq.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create a new RFQ.");
      setCreating(false);
    }
  }

  const productType = (rfq: Rfq) => {
    const v = (rfq.specCard as { productType?: string })?.productType;
    return v ? v.replaceAll("_", " ") : "Not yet specified";
  };

  return (
    <div>
      <PageHeader
        title="Your RFQs"
        subtitle="Describe what you need in plain language — the copilot turns it into a structured RFQ."
        action={
          <Button onClick={createRfq} disabled={creating} data-testid="new-rfq-button">
            {creating ? "Creating…" : "+ New RFQ"}
          </Button>
        }
      />
      {error && <ErrorNote message={error} />}
      {rfqs === null && <Spinner />}
      {rfqs?.length === 0 && (
        <Card>
          <p className="text-sm text-zinc-500">No RFQs yet. Start one above.</p>
        </Card>
      )}
      <div className="flex flex-col gap-2">
        {rfqs?.map((rfq) => (
          <Link key={rfq.id} href={`/buyer/rfqs/${rfq.id}`}>
            <Card className="flex items-center justify-between transition-colors hover:border-zinc-400 dark:hover:border-zinc-600">
              <div>
                <div className="text-sm font-medium">{productType(rfq)}</div>
                <div className="text-xs text-zinc-400">
                  {new Date(rfq.createdAt).toLocaleString("en-IN")}
                </div>
              </div>
              <StatusBadge status={rfq.status} />
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
