"use client";

import { useEffect, useState, use as usePromise } from "react";
import { api, ApiError } from "@/lib/api-client";
import { Button, Card, ErrorNote, PageHeader, Spinner, StatusBadge, paise } from "@/components/ui";
import { MessageThread } from "@/components/MessageThread";

interface SpecField<T> {
  value: T | null;
  assumed: boolean;
}
interface SpecCard {
  productType: string;
  quantity: SpecField<number> & { uom: string };
  gsm: SpecField<number>;
  city: SpecField<string>;
}
interface Quote {
  id: string;
  ratePaise: number;
  rateUom: string;
  freightAmountPaise: number;
  freightBasis: string;
  paymentTermsDays: number;
  gstBasisPoints: number;
  status: string;
  notes: string | null;
}
interface Invite {
  id: string;
  status: string;
  threadId: string;
  declineReason: string | null;
  rfq: { specCard: SpecCard };
  quotes: Quote[];
}

const DECLINE_REASONS = [
  { value: "OUT_OF_STOCK", label: "Out of stock" },
  { value: "QTY_TOO_SMALL", label: "Quantity too small" },
  { value: "WRONG_GRADE", label: "Wrong grade/spec" },
  { value: "CANNOT_MEET_DATE", label: "Cannot meet delivery date" },
  { value: "OTHER", label: "Other" },
];

function specField<T>(f: SpecField<T> | undefined, suffix = ""): string {
  if (!f || f.value === null || f.value === undefined) return "not stated";
  return `${f.value}${suffix}${f.assumed ? " (assumed)" : ""}`;
}

export default function InviteDetailPage({ params }: { params: Promise<{ inviteId: string }> }) {
  const { inviteId } = usePromise(params);

  const [invite, setInvite] = useState<Invite | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [form, setForm] = useState({
    ratePaise: "",
    rateUom: "KG",
    freightAmountPaise: "0",
    freightBasis: "EX_WORKS",
    paymentTermsDays: "30",
    gstBasisPoints: "1800",
    notes: "",
    // Left blank unless this quote deviates from the RFQ's spec card --
    // see lib/spec-deviations.ts. Blank means "quoting exactly what was asked."
    quotedGsm: "",
    quotedQuantity: "",
  });
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [declineReason, setDeclineReason] = useState("OUT_OF_STOCK");
  const [declineBusy, setDeclineBusy] = useState(false);
  const [declineError, setDeclineError] = useState<string | null>(null);

  async function load() {
    try {
      setInvite(await api.get<Invite>(`/api/invites/${inviteId}`));
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Could not load this invite.");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteId]);

  async function submitQuote(e: React.FormEvent) {
    e.preventDefault();
    setQuoteBusy(true);
    setQuoteError(null);
    try {
      await api.post(`/api/invites/${inviteId}/quote`, {
        ratePaise: Math.round(Number(form.ratePaise) * 100),
        rateUom: form.rateUom,
        freightAmountPaise: Math.round(Number(form.freightAmountPaise) * 100),
        freightBasis: form.freightBasis,
        paymentTermsDays: Number(form.paymentTermsDays),
        gstBasisPoints: Number(form.gstBasisPoints),
        notes: form.notes || undefined,
        quotedGsm: form.quotedGsm === "" ? undefined : Number(form.quotedGsm),
        quotedQuantity: form.quotedQuantity === "" ? undefined : Number(form.quotedQuantity),
      });
      await load();
    } catch (err) {
      setQuoteError(err instanceof ApiError ? err.message : "Could not submit that quote.");
    } finally {
      setQuoteBusy(false);
    }
  }

  async function submitDecline(e: React.FormEvent) {
    e.preventDefault();
    setDeclineBusy(true);
    setDeclineError(null);
    try {
      await api.post(`/api/invites/${inviteId}/decline`, { reason: declineReason });
      await load();
    } catch (err) {
      setDeclineError(err instanceof ApiError ? err.message : "Could not decline this invite.");
    } finally {
      setDeclineBusy(false);
    }
  }

  if (loadError) return <ErrorNote message={loadError} />;
  if (!invite) return <Spinner />;

  const spec = invite.rfq.specCard;
  // QUOTED is included deliberately: the BRD's demo script has a supplier
  // revise their quote after the buyer counters (quote/route.ts already
  // supersedes any prior ACTIVE quote on resubmission -- see its own
  // comment -- so the backend has always supported this; the form was
  // just hidden the moment a supplier had quoted once, with no way back).
  // A terminal state (DECLINED, ACCEPTED, CLOSED_NOT_SELECTED, NO_RESPONSE)
  // still hides it -- there's nothing left to revise once the invite is
  // closed out.
  const canRespond = invite.status === "INVITED" || invite.status === "VIEWED" || invite.status === "QUOTED";
  const latestQuote = invite.quotes[0];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="RFQ invite" subtitle={invite.id} action={<StatusBadge status={invite.status} />} />

      <Card>
        <h2 className="mb-2 text-sm font-semibold">Spec card</h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
          <dt className="text-zinc-400">Product</dt>
          <dd>{spec?.productType?.replaceAll("_", " ") ?? "not stated"}</dd>
          <dt className="text-zinc-400">Quantity</dt>
          <dd>{specField(spec?.quantity, ` ${spec?.quantity?.uom ?? ""}`)}</dd>
          <dt className="text-zinc-400">GSM</dt>
          <dd>{specField(spec?.gsm)}</dd>
          <dt className="text-zinc-400">City</dt>
          <dd>{specField(spec?.city)}</dd>
        </dl>
      </Card>

      {latestQuote && (
        <Card>
          <h2 className="mb-2 text-sm font-semibold">Your latest quote</h2>
          <p className="text-sm">
            {paise(latestQuote.ratePaise)}/{latestQuote.rateUom} + {paise(latestQuote.freightAmountPaise)} freight (
            {latestQuote.freightBasis.replaceAll("_", " ")}), {latestQuote.paymentTermsDays}d terms, GST{" "}
            {(latestQuote.gstBasisPoints / 100).toFixed(2)}% <StatusBadge status={latestQuote.status} />
          </p>
          {latestQuote.notes && <p className="mt-1 text-sm text-zinc-500">{latestQuote.notes}</p>}
        </Card>
      )}

      {canRespond && (
        <Card>
          <h2 className="mb-3 text-sm font-semibold">{latestQuote ? "Revise your quote" : "Respond"}</h2>
          <form onSubmit={submitQuote} className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">Rate (₹) per {form.rateUom}</span>
              <input
                data-testid="quote-rate-input"
                required
                type="number"
                min="0"
                step="0.01"
                value={form.ratePaise}
                onChange={(e) => setForm((f) => ({ ...f, ratePaise: e.target.value }))}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">Unit</span>
              <select
                value={form.rateUom}
                onChange={(e) => setForm((f) => ({ ...f, rateUom: e.target.value }))}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              >
                <option value="KG">KG</option>
                <option value="PIECES">PIECES</option>
                <option value="BAG">BAG</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">Freight (₹)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.freightAmountPaise}
                onChange={(e) => setForm((f) => ({ ...f, freightAmountPaise: e.target.value }))}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">Freight basis</span>
              <select
                value={form.freightBasis}
                onChange={(e) => setForm((f) => ({ ...f, freightBasis: e.target.value }))}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              >
                <option value="EX_WORKS">Ex works</option>
                <option value="FOR_DESTINATION">FOR destination</option>
                <option value="DELIVERED">Delivered</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">Payment terms (days)</span>
              <input
                data-testid="quote-payment-terms-input"
                type="number"
                min="0"
                value={form.paymentTermsDays}
                onChange={(e) => setForm((f) => ({ ...f, paymentTermsDays: e.target.value }))}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">GST %</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.gstBasisPoints ? (Number(form.gstBasisPoints) / 100).toString() : ""}
                onChange={(e) => setForm((f) => ({ ...f, gstBasisPoints: String(Math.round(Number(e.target.value) * 100)) }))}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">GSM supplied (if different)</span>
              <input
                data-testid="quote-gsm-input"
                type="number"
                min="0"
                placeholder="Same as requested"
                value={form.quotedGsm}
                onChange={(e) => setForm((f) => ({ ...f, quotedGsm: e.target.value }))}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-500">Quantity you can supply (if different)</span>
              <input
                data-testid="quote-quantity-input"
                type="number"
                min="0"
                placeholder="Same as requested"
                value={form.quotedQuantity}
                onChange={(e) => setForm((f) => ({ ...f, quotedQuantity: e.target.value }))}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            <label className="col-span-2 flex flex-col gap-1 sm:col-span-3">
              <span className="text-zinc-500">Notes (optional)</span>
              <input
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            {quoteError && (
              <div className="col-span-2 sm:col-span-3">
                <ErrorNote message={quoteError} />
              </div>
            )}
            <div className="col-span-2 sm:col-span-3">
              <Button type="submit" disabled={quoteBusy} data-testid="submit-quote-button">
                {quoteBusy ? "Sending…" : latestQuote ? "Send revised quote" : "Send quote"}
              </Button>
            </div>
          </form>

          <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <form onSubmit={submitDecline} className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-zinc-500">Or decline, with reason</span>
                <select
                  value={declineReason}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  className="rounded-lg border border-zinc-300 px-3 py-2 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
                >
                  {DECLINE_REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit" variant="danger" disabled={declineBusy} data-testid="decline-invite-button">
                {declineBusy ? "Declining…" : "Decline"}
              </Button>
            </form>
            {declineError && (
              <div className="mt-2">
                <ErrorNote message={declineError} />
              </div>
            )}
          </div>
        </Card>
      )}

      <Card>
        <h2 className="mb-2 text-sm font-semibold">Messages with the buyer</h2>
        <MessageThread threadId={invite.threadId} />
      </Card>
    </div>
  );
}
