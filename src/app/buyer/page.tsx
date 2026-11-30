"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api-client";
import { Button, Card, ErrorNote, PageHeader, Spinner, StatusBadge, paise } from "@/components/ui";

interface Rfq {
  id: string;
  status: string;
  specCard: Record<string, unknown>;
  createdAt: string;
}

interface OrderHistoryItem {
  id: string;
  poNumber: string;
  amountPaise: number;
  status: string;
  createdAt: string;
  rfq: { specCard: Record<string, unknown> };
  supplier: { supplierProfile: { businessName: string } | null };
}

export default function BuyerDashboard() {
  const router = useRouter();
  const [rfqs, setRfqs] = useState<Rfq[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // FR-B14: "Reorder from history" -- last ten orders, "Same again"
  // pre-fills a new RFQ from the same spec card.
  const [orders, setOrders] = useState<OrderHistoryItem[] | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [reorderingId, setReorderingId] = useState<string | null>(null);

  async function load() {
    try {
      setRfqs(await api.get<Rfq[]>("/api/rfqs"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load your RFQs.");
    }
  }

  async function loadOrders() {
    try {
      setOrders(await api.get<OrderHistoryItem[]>("/api/orders"));
    } catch (err) {
      setOrdersError(err instanceof ApiError ? err.message : "Could not load your order history.");
    }
  }

  useEffect(() => {
    load();
    loadOrders();
  }, []);

  async function reorder(orderId: string, mode: "SAME_SUPPLIER" | "FRESH_SHORTLIST") {
    setReorderingId(orderId);
    setOrdersError(null);
    try {
      const rfq = await api.post<Rfq>(`/api/orders/${orderId}/reorder`, { mode });
      router.push(`/buyer/rfqs/${rfq.id}`);
    } catch (err) {
      setOrdersError(err instanceof ApiError ? err.message : "Could not reorder.");
      setReorderingId(null);
    }
  }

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

  const productTypeOf = (specCard: Record<string, unknown>) => {
    const v = (specCard as { productType?: string })?.productType;
    return v ? v.replaceAll("_", " ") : "Not yet specified";
  };
  const productType = (rfq: Rfq) => productTypeOf(rfq.specCard);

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

      <div className="mt-8">
        <h2 className="mb-2 text-sm font-semibold">Order history</h2>
        {ordersError && <ErrorNote message={ordersError} />}
        {orders === null && !ordersError && <Spinner />}
        {orders?.length === 0 && (
          <Card>
            <p className="text-sm text-zinc-500">No completed orders yet.</p>
          </Card>
        )}
        <div className="flex flex-col gap-2">
          {orders?.slice(0, 10).map((order) => (
            <Card key={order.id} className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">
                  {productTypeOf(order.rfq.specCard)}{" "}
                  <span className="font-normal text-zinc-400">
                    · {order.supplier.supplierProfile?.businessName ?? "Unknown supplier"}
                  </span>
                </div>
                <div className="text-xs text-zinc-400">
                  {paise(order.amountPaise)} · {new Date(order.createdAt).toLocaleString("en-IN")}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <StatusBadge status={order.status} />
                <Button
                  variant="secondary"
                  disabled={reorderingId === order.id}
                  onClick={() => reorder(order.id, "SAME_SUPPLIER")}
                  data-testid={`reorder-same-supplier-${order.id}`}
                >
                  {reorderingId === order.id ? "…" : "Same again"}
                </Button>
                <Button
                  variant="secondary"
                  disabled={reorderingId === order.id}
                  onClick={() => reorder(order.id, "FRESH_SHORTLIST")}
                  data-testid={`reorder-fresh-shortlist-${order.id}`}
                >
                  {reorderingId === order.id ? "…" : "New shortlist"}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
