"use client";

import { useEffect, useState, use as usePromise } from "react";
import { useRouter } from "next/navigation";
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
interface Rfq {
  id: string;
  status: string;
  specCard: Partial<SpecCard>;
  priceBandMinPaise: number | null;
  priceBandMaxPaise: number | null;
}
interface DraftResponse {
  rfq: Rfq;
  specCard: SpecCard;
  summary: string;
  clarifyingQuestions: string[];
  readyToPublish: boolean;
}
interface ShortlistItem {
  supplierId: string;
  rankReason: string;
  businessName: string | null;
  city: string | null;
  minOrderQty: number | null;
}
interface ComparisonRow {
  id: string;
  status: string;
  rankReason: string;
  declineReason: string | null;
  supplier: { businessName: string; city: string };
  quotes: {
    id: string;
    ratePaise: number;
    rateUom: string;
    freightAmountPaise: number;
    freightBasis: string;
    paymentTermsDays: number;
    status: string;
  }[];
  // Computed server-side (lib/landed-cost.ts), per FR-B8 -- the board
  // ranks and marks the lowest on landed cost, never on raw rate.
  landedCostPaise: number | null;
  isLowestLandedCost: boolean;
  // Computed server-side (lib/spec-deviations.ts), per FR-B8's second half --
  // fields where the supplier's quote states a different value than the spec
  // card asked for. Empty when the supplier is quoting exactly what was asked.
  specDeviations: ("gsm" | "quantity")[];
}

const SPEC_DEVIATION_LABELS: Record<"gsm" | "quantity", string> = {
  gsm: "GSM differs from request",
  quantity: "Quantity differs from request",
};
interface InviteDetail {
  id: string;
  threadId: string;
}

function specField<T>(f: SpecField<T> | undefined, suffix = ""): string {
  if (!f || f.value === null || f.value === undefined) return "not stated";
  return `${f.value}${suffix}${f.assumed ? " (assumed)" : ""}`;
}

export default function RfqDetailPage({ params }: { params: Promise<{ rfqId: string }> }) {
  const { rfqId } = usePromise(params);
  const router = useRouter();

  const [rfq, setRfq] = useState<Rfq | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [rawText, setRawText] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftResponse | null>(null);

  const [matchBusy, setMatchBusy] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [shortlist, setShortlist] = useState<ShortlistItem[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [comparison, setComparison] = useState<ComparisonRow[] | null>(null);
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, InviteDetail>>({});
  const [acceptBusy, setAcceptBusy] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  const [negotiateFor, setNegotiateFor] = useState<string | null>(null);
  const [buyerGoal, setBuyerGoal] = useState("");
  const [negotiateBusy, setNegotiateBusy] = useState(false);
  const [negotiateError, setNegotiateError] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");
  const [counterBusy, setCounterBusy] = useState(false);
  const [counterError, setCounterError] = useState<string | null>(null);
  const [threadRefreshKey, setThreadRefreshKey] = useState<Record<string, number>>({});

  async function loadRfq() {
    try {
      const data = await api.get<Rfq>(`/api/rfqs/${rfqId}`);
      setRfq(data);
      if (data.specCard && (data.specCard as SpecCard).productType) {
        setDraft((prev) => prev ?? { rfq: data, specCard: data.specCard as SpecCard, summary: "", clarifyingQuestions: [], readyToPublish: true });
      }
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Could not load this RFQ.");
    }
  }

  async function loadComparison() {
    try {
      setComparison(await api.get<ComparisonRow[]>(`/api/rfqs/${rfqId}/comparison`));
    } catch (err) {
      setComparisonError(err instanceof ApiError ? err.message : "Could not load the comparison board.");
    }
  }

  useEffect(() => {
    loadRfq();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rfqId]);

  useEffect(() => {
    if (rfq && rfq.status !== "DRAFT") loadComparison();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rfq?.status]);

  async function submitDraft(e: React.FormEvent) {
    e.preventDefault();
    setDraftBusy(true);
    setDraftError(null);
    try {
      const result = await api.post<DraftResponse>(`/api/rfqs/${rfqId}/draft`, { rawText });
      setDraft(result);
      setRfq(result.rfq);
      setShortlist(null);
    } catch (err) {
      setDraftError(err instanceof ApiError ? err.message : "Could not draft the spec card.");
    } finally {
      setDraftBusy(false);
    }
  }

  async function findSuppliers() {
    setMatchBusy(true);
    setMatchError(null);
    try {
      const result = await api.post<{ shortlist: ShortlistItem[] }>(`/api/rfqs/${rfqId}/match`);
      setShortlist(result.shortlist);
      setSelected(new Set(result.shortlist.map((s) => s.supplierId)));
    } catch (err) {
      setMatchError(err instanceof ApiError ? err.message : "Could not find matching suppliers.");
    } finally {
      setMatchBusy(false);
    }
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function sendInvites() {
    if (!shortlist) return;
    setInviteBusy(true);
    setInviteError(null);
    try {
      const candidates = shortlist
        .filter((s) => selected.has(s.supplierId))
        .map((s) => ({ supplierId: s.supplierId, rankReason: s.rankReason }));
      await api.post(`/api/rfqs/${rfqId}/invite`, { candidates });
      await loadRfq();
    } catch (err) {
      setInviteError(err instanceof ApiError ? err.message : "Could not send invites.");
    } finally {
      setInviteBusy(false);
    }
  }

  async function toggleExpand(inviteId: string) {
    if (expanded[inviteId]) {
      setExpanded((prev) => {
        const next = { ...prev };
        delete next[inviteId];
        return next;
      });
      return;
    }
    try {
      const invite = await api.get<InviteDetail>(`/api/invites/${inviteId}`);
      setExpanded((prev) => ({ ...prev, [inviteId]: invite }));
    } catch {
      // non-fatal -- just don't expand
    }
  }

  async function acceptQuote(quoteId: string) {
    setAcceptBusy(quoteId);
    setAcceptError(null);
    try {
      const result = await api.post<{ order: { id: string } }>(`/api/rfqs/${rfqId}/orders`, { quoteId });
      router.push(`/orders/${result.order.id}`);
    } catch (err) {
      setAcceptError(err instanceof ApiError ? err.message : "Could not place the order.");
      setAcceptBusy(null);
    }
  }

  function openNegotiate(inviteId: string) {
    setNegotiateFor((prev) => (prev === inviteId ? null : inviteId));
    setBuyerGoal("");
    setDraftText("");
    setNegotiateError(null);
    setCounterError(null);
  }

  async function runNegotiate(inviteId: string) {
    setNegotiateBusy(true);
    setNegotiateError(null);
    try {
      const result = await api.post<{ draftMessage: string; suggestedCounterRatePaise: number | null }>(
        `/api/invites/${inviteId}/negotiate`,
        { buyerGoal }
      );
      setDraftText(result.draftMessage);
    } catch (err) {
      setNegotiateError(err instanceof ApiError ? err.message : "Could not draft a counter-offer.");
    } finally {
      setNegotiateBusy(false);
    }
  }

  async function sendCounter(inviteId: string) {
    setCounterBusy(true);
    setCounterError(null);
    try {
      await api.post(`/api/invites/${inviteId}/counter`, { body: draftText, draftedByAgent: true });
      setNegotiateFor(null);
      setThreadRefreshKey((prev) => ({ ...prev, [inviteId]: (prev[inviteId] ?? 0) + 1 }));
    } catch (err) {
      setCounterError(err instanceof ApiError ? err.message : "Could not send the counter-offer.");
    } finally {
      setCounterBusy(false);
    }
  }

  if (loadError) return <ErrorNote message={loadError} />;
  if (!rfq) return <Spinner />;

  const specCard = draft?.specCard;
  const isDraft = rfq.status === "DRAFT";

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="RFQ" subtitle={rfq.id} action={<StatusBadge status={rfq.status} />} />

      {isDraft && (
        <Card>
          <h2 className="mb-2 text-sm font-semibold">1. Describe what you need</h2>
          <form onSubmit={submitDraft} className="flex flex-col gap-2">
            <textarea
              data-testid="raw-text-input"
              required
              rows={3}
              placeholder="e.g. Need 5000 kg woven HDPE bags, 90 gsm, delivered to Indore"
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
            {draftError && <ErrorNote message={draftError} />}
            <Button type="submit" disabled={draftBusy} data-testid="draft-rfq-button" className="self-start">
              {draftBusy ? "Drafting…" : "Draft RFQ"}
            </Button>
          </form>
        </Card>
      )}

      {specCard && (
        <Card>
          <h2 className="mb-2 text-sm font-semibold">Spec card</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            <dt className="text-zinc-400">Product</dt>
            <dd className="col-span-1">{specCard.productType?.replaceAll("_", " ") ?? "not stated"}</dd>
            <dt className="text-zinc-400">Quantity</dt>
            <dd>{specField(specCard.quantity, ` ${specCard.quantity?.uom ?? ""}`)}</dd>
            <dt className="text-zinc-400">GSM</dt>
            <dd>{specField(specCard.gsm)}</dd>
            <dt className="text-zinc-400">City</dt>
            <dd>{specField(specCard.city)}</dd>
          </dl>
          {draft && draft.clarifyingQuestions.length > 0 && (
            <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm dark:bg-amber-950">
              <p className="mb-1 font-medium text-amber-800 dark:text-amber-300">A few things to confirm:</p>
              <ul className="list-inside list-disc text-amber-700 dark:text-amber-400">
                {draft.clarifyingQuestions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          )}
          {draft?.summary && <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">{draft.summary}</p>}

          {isDraft && (
            <div className="mt-4">
              <Button onClick={findSuppliers} disabled={matchBusy} data-testid="find-suppliers-button">
                {matchBusy ? "Searching…" : "2. Find matching suppliers"}
              </Button>
              {matchError && <div className="mt-2"><ErrorNote message={matchError} /></div>}
            </div>
          )}
        </Card>
      )}

      {shortlist && isDraft && (
        <Card>
          <h2 className="mb-2 text-sm font-semibold">3. Approve suppliers to invite</h2>
          {shortlist.length === 0 && <p className="text-sm text-zinc-500">No matching suppliers found for this spec.</p>}
          <div className="flex flex-col gap-2">
            {shortlist.map((s) => (
              <label
                key={s.supplierId}
                className="flex cursor-pointer items-start gap-3 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800"
              >
                <input
                  type="checkbox"
                  checked={selected.has(s.supplierId)}
                  onChange={() => toggle(s.supplierId)}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-medium">
                    {s.businessName ?? s.supplierId} {s.city && <span className="font-normal text-zinc-400">· {s.city}</span>}
                  </div>
                  <div className="text-zinc-500">{s.rankReason}</div>
                </div>
              </label>
            ))}
          </div>
          {shortlist.length > 0 && (
            <div className="mt-3">
              <Button
                onClick={sendInvites}
                disabled={inviteBusy || selected.size === 0}
                data-testid="send-invites-button"
              >
                {inviteBusy ? "Sending…" : `Invite ${selected.size} selected supplier${selected.size === 1 ? "" : "s"}`}
              </Button>
              {inviteError && <div className="mt-2"><ErrorNote message={inviteError} /></div>}
            </div>
          )}
        </Card>
      )}

      {!isDraft && (
        <Card>
          <h2 className="mb-3 text-sm font-semibold">Comparison board</h2>
          {comparisonError && <ErrorNote message={comparisonError} />}
          {comparison === null && !comparisonError && <Spinner />}
          {comparison?.length === 0 && <p className="text-sm text-zinc-500">No suppliers invited yet.</p>}
          <div className="flex flex-col gap-2">
            {comparison?.map((row) => {
              const quote = row.quotes[0];
              return (
                <div key={row.id} className="rounded-lg border border-zinc-200 dark:border-zinc-800">
                  <button
                    onClick={() => toggleExpand(row.id)}
                    className="flex w-full items-center justify-between gap-2 p-3 text-left text-sm"
                  >
                    <div>
                      <div className="font-medium">
                        {row.supplier.businessName} <span className="font-normal text-zinc-400">· {row.supplier.city}</span>
                      </div>
                      <div className="text-zinc-500">{row.rankReason}</div>
                      {row.declineReason && (
                        <div className="text-red-500">Declined: {row.declineReason.replaceAll("_", " ")}</div>
                      )}
                      {quote && (
                        <div className="mt-1 text-zinc-700 dark:text-zinc-300">
                          {paise(quote.ratePaise)}/{quote.rateUom} + {paise(quote.freightAmountPaise)} freight ({quote.freightBasis.replaceAll("_", " ")}), {quote.paymentTermsDays}d terms
                        </div>
                      )}
                      {row.landedCostPaise !== null && (
                        <div
                          data-testid={`landed-cost-${row.id}`}
                          className={
                            row.isLowestLandedCost
                              ? "mt-1 font-medium text-emerald-600 dark:text-emerald-400"
                              : "mt-1 text-zinc-500"
                          }
                        >
                          Landed cost: {paise(row.landedCostPaise)}/{quote?.rateUom}
                          {row.isLowestLandedCost && (
                            <span
                              data-testid={`lowest-landed-cost-badge-${row.id}`}
                              className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300"
                            >
                              Lowest landed cost
                            </span>
                          )}
                        </div>
                      )}
                      {row.specDeviations.length > 0 && (
                        <div
                          data-testid={`spec-deviation-flag-${row.id}`}
                          className="mt-1 flex flex-wrap gap-1"
                        >
                          {row.specDeviations.map((field) => (
                            <span
                              key={field}
                              className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-900 dark:text-amber-300"
                            >
                              ⚠ {SPEC_DEVIATION_LABELS[field]}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <StatusBadge status={row.status} />
                  </button>
                  {expanded[row.id] && (
                    <div className="border-t border-zinc-200 p-3 dark:border-zinc-800">
                      <MessageThread
                        key={threadRefreshKey[row.id] ?? 0}
                        threadId={expanded[row.id].threadId}
                      />
                      {quote && quote.status === "ACTIVE" && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button
                            onClick={() => acceptQuote(quote.id)}
                            disabled={acceptBusy === quote.id}
                            data-testid="accept-quote-button"
                          >
                            {acceptBusy === quote.id ? "Placing order…" : "Accept this quote & place order"}
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={() => openNegotiate(row.id)}
                            data-testid="counter-offer-button"
                          >
                            {negotiateFor === row.id ? "Cancel" : "Counter-offer"}
                          </Button>
                        </div>
                      )}

                      {negotiateFor === row.id && (
                        <div className="mt-3 flex flex-col gap-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                          <label className="text-xs font-medium text-zinc-500">
                            What are you hoping for? (e.g. "₹2/kg lower, same terms")
                          </label>
                          <input
                            type="text"
                            value={buyerGoal}
                            onChange={(e) => setBuyerGoal(e.target.value)}
                            placeholder="Your goal for this counter-offer"
                            data-testid="buyer-goal-input"
                            className="rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
                          />
                          <Button
                            variant="secondary"
                            onClick={() => runNegotiate(row.id)}
                            disabled={negotiateBusy}
                            data-testid="draft-counter-button"
                            className="self-start"
                          >
                            {negotiateBusy ? "Drafting…" : "Draft counter-offer"}
                          </Button>
                          {negotiateError && <ErrorNote message={negotiateError} />}

                          {draftText && (
                            <>
                              <label className="text-xs font-medium text-zinc-500">
                                Review and edit before sending — this goes to the supplier as your own message.
                              </label>
                              <textarea
                                rows={3}
                                value={draftText}
                                onChange={(e) => setDraftText(e.target.value)}
                                data-testid="counter-offer-text"
                                className="rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
                              />
                              <Button
                                onClick={() => sendCounter(row.id)}
                                disabled={counterBusy || !draftText.trim()}
                                data-testid="send-counter-button"
                                className="self-start"
                              >
                                {counterBusy ? "Sending…" : "Send counter"}
                              </Button>
                              {counterError && <ErrorNote message={counterError} />}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {acceptError && <div className="mt-2"><ErrorNote message={acceptError} /></div>}
        </Card>
      )}
    </div>
  );
}
