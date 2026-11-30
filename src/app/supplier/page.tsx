"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api-client";
import { Card, ErrorNote, PageHeader, Spinner, StatusBadge } from "@/components/ui";

interface Invite {
  id: string;
  status: string;
  invitedAt: string;
  rankReason: string;
  rfq: { specCard: { productType?: string; quantity?: { value?: number; uom?: string }; city?: { value?: string } }; status: string };
}

export default function SupplierDashboard() {
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Invite[]>("/api/invites")
      .then(setInvites)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load your invites."));
  }, []);

  return (
    <div>
      <PageHeader title="Your invites" subtitle="RFQs buyers have invited you to quote on." />
      {error && <ErrorNote message={error} />}
      {invites === null && !error && <Spinner />}
      {invites?.length === 0 && (
        <Card>
          <p className="text-sm text-zinc-500">No invites yet. New ones will show up here.</p>
        </Card>
      )}
      <div className="flex flex-col gap-2">
        {invites?.map((inv) => {
          const spec = inv.rfq.specCard;
          return (
            <Link key={inv.id} href={`/supplier/invites/${inv.id}`}>
              <Card className="flex items-center justify-between transition-colors hover:border-zinc-400 dark:hover:border-zinc-600">
                <div>
                  <div className="text-sm font-medium">
                    {spec?.productType?.replaceAll("_", " ") ?? "—"}
                    {spec?.quantity?.value ? ` · ${spec.quantity.value} ${spec.quantity.uom ?? ""}` : ""}
                  </div>
                  <div className="text-xs text-zinc-400">{new Date(inv.invitedAt).toLocaleString("en-IN")}</div>
                </div>
                <StatusBadge status={inv.status} />
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
