"use client";

import { useEffect, useState, use as usePromise } from "react";
import { api, ApiError } from "@/lib/api-client";
import { useSession } from "@/lib/use-session";
import { Button, Card, ErrorNote, PageHeader, Spinner, StatusBadge, paise } from "@/components/ui";

interface Hold {
  id: string;
  state: string;
  amountPaise: number;
  fundedAt: string | null;
  deliveryConfirmedAt: string | null;
  autoReleaseAt: string | null;
  releasedAt: string | null;
}
interface Dispute {
  id: string;
  specField: string;
  description: string;
  state: string;
}
interface Order {
  id: string;
  poNumber: string;
  amountPaise: number;
  status: string;
  createdAt: string;
  hold: Hold | null;
  buyer: { name: string; buyerProfile: { businessName: string } | null };
  supplier: { name: string; supplierProfile: { businessName: string } | null };
  disputes: Dispute[];
  invoiceNumber: string | null;
  ewayBillNumber: string | null;
  dispatchedAt: string | null;
}

export default function OrderDetailPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = usePromise(params);
  const { user } = useSession();

  const [order, setOrder] = useState<Order | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [disputeOpen, setDisputeOpen] = useState(false);
  const [specField, setSpecField] = useState("quantity");
  const [description, setDescription] = useState("");

  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [ewayBillNumber, setEwayBillNumber] = useState("");

  async function load() {
    try {
      setOrder(await api.get<Order>(`/api/orders/${orderId}`));
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Could not load this order.");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  async function runAction(key: string, fn: () => Promise<unknown>) {
    setActionBusy(key);
    setActionError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "That action failed.");
    } finally {
      setActionBusy(null);
    }
  }

  async function submitDispute(e: React.FormEvent) {
    e.preventDefault();
    await runAction("dispute", () =>
      api.post(`/api/orders/${orderId}/dispute`, { specField, description })
    );
    setDisputeOpen(false);
    setDescription("");
  }

  async function submitDispatch(e: React.FormEvent) {
    e.preventDefault();
    await runAction("dispatch", () =>
      api.post(`/api/orders/${orderId}/dispatch`, { invoiceNumber, ewayBillNumber })
    );
  }

  if (loadError) return <ErrorNote message={loadError} />;
  if (!order) return <Spinner />;

  const isBuyer = user?.role === "BUYER";
  const isSupplier = user?.role === "SUPPLIER";
  const hold = order.hold;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={order.poNumber}
        subtitle={paise(order.amountPaise)}
        action={
          <span data-testid="order-status-badge">
            <StatusBadge status={order.status} />
          </span>
        }
      />

      <Card>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-zinc-400">Buyer</dt>
          <dd>{order.buyer.buyerProfile?.businessName ?? order.buyer.name}</dd>
          <dt className="text-zinc-400">Supplier</dt>
          <dd>{order.supplier.supplierProfile?.businessName ?? order.supplier.name}</dd>
          <dt className="text-zinc-400">Placed</dt>
          <dd>{new Date(order.createdAt).toLocaleString("en-IN")}</dd>
        </dl>
      </Card>

      <Card>
        <h2 className="mb-2 text-sm font-semibold">Dispatch</h2>
        {order.dispatchedAt ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-zinc-400">Invoice</dt>
            <dd>{order.invoiceNumber}</dd>
            <dt className="text-zinc-400">E-way bill</dt>
            <dd>{order.ewayBillNumber}</dd>
            <dt className="text-zinc-400">Dispatched</dt>
            <dd>{new Date(order.dispatchedAt).toLocaleString("en-IN")}</dd>
          </dl>
        ) : isSupplier && order.status === "CREATED" ? (
          <form onSubmit={submitDispatch} className="flex flex-wrap items-end gap-2 text-sm">
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">Invoice number</span>
              <input
                required
                data-testid="invoice-number-input"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">E-way bill number</span>
              <input
                required
                data-testid="eway-bill-input"
                value={ewayBillNumber}
                onChange={(e) => setEwayBillNumber(e.target.value)}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            <Button type="submit" disabled={actionBusy === "dispatch"} data-testid="mark-dispatched-button">
              {actionBusy === "dispatch" ? "Saving…" : "Mark dispatched"}
            </Button>
          </form>
        ) : (
          <p className="text-sm text-zinc-500">Not dispatched yet.</p>
        )}
      </Card>

      <Card>
        <h2 className="mb-2 text-sm font-semibold">Escrow hold</h2>
        {hold ? (
          <>
            <div className="mb-3 flex items-center gap-2 text-sm">
              <span data-testid="hold-status-badge">
                <StatusBadge status={hold.state} />
              </span>
              <span className="text-zinc-500">{paise(hold.amountPaise)}</span>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-zinc-500 sm:grid-cols-4">
              <dt>Funded</dt>
              <dd>{hold.fundedAt ? new Date(hold.fundedAt).toLocaleString("en-IN") : "—"}</dd>
              <dt>Delivery confirmed</dt>
              <dd>{hold.deliveryConfirmedAt ? new Date(hold.deliveryConfirmedAt).toLocaleString("en-IN") : "—"}</dd>
              <dt>Auto-release at</dt>
              <dd>{hold.autoReleaseAt ? new Date(hold.autoReleaseAt).toLocaleString("en-IN") : "—"}</dd>
              <dt>Released</dt>
              <dd>{hold.releasedAt ? new Date(hold.releasedAt).toLocaleString("en-IN") : "—"}</dd>
            </dl>

            {isBuyer && (
              <div className="mt-4 flex flex-wrap gap-2">
                {hold.state === "INITIATED" && (
                  <Button
                    onClick={() => runAction("fund", () => api.post(`/api/orders/${orderId}/fund`))}
                    disabled={actionBusy === "fund"}
                    data-testid="fund-hold-button"
                  >
                    {actionBusy === "fund" ? "Funding…" : "Fund hold"}
                  </Button>
                )}
                {hold.state === "FUNDED" && (
                  <Button
                    onClick={() => runAction("confirm", () => api.post(`/api/orders/${orderId}/confirm-delivery`))}
                    disabled={actionBusy === "confirm"}
                    data-testid="confirm-delivery-button"
                  >
                    {actionBusy === "confirm" ? "Confirming…" : "Confirm delivery"}
                  </Button>
                )}
                {(hold.state === "FUNDED" || hold.state === "DELIVERY_CONFIRMED") && (
                  <Button variant="danger" onClick={() => setDisputeOpen((v) => !v)} data-testid="open-dispute-button">
                    Raise a dispute
                  </Button>
                )}
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-zinc-500">No hold created yet.</p>
        )}
        {actionError && (
          <div className="mt-2">
            <ErrorNote message={actionError} />
          </div>
        )}
      </Card>

      {disputeOpen && (
        <Card>
          <h2 className="mb-2 text-sm font-semibold">Raise a dispute</h2>
          <form onSubmit={submitDispute} className="flex flex-col gap-2 text-sm">
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">Spec field in question</span>
              <input
                value={specField}
                onChange={(e) => setSpecField(e.target.value)}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">Description</span>
              <textarea
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            <Button type="submit" variant="danger" disabled={actionBusy === "dispute"} className="self-start">
              {actionBusy === "dispute" ? "Submitting…" : "Submit dispute"}
            </Button>
          </form>
        </Card>
      )}

      {order.disputes.length > 0 && (
        <Card>
          <h2 className="mb-2 text-sm font-semibold">Disputes</h2>
          <div className="flex flex-col gap-2">
            {order.disputes.map((d) => (
              <div key={d.id} className="rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{d.specField}</span>
                  <StatusBadge status={d.state} />
                </div>
                <p className="mt-1 text-zinc-500">{d.description}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
