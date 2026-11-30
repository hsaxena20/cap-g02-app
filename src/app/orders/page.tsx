"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api-client";
import { Card, ErrorNote, PageHeader, Spinner, StatusBadge, paise } from "@/components/ui";

interface Order {
  id: string;
  poNumber: string;
  amountPaise: number;
  status: string;
  createdAt: string;
  hold: { state: string } | null;
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Order[]>("/api/orders")
      .then(setOrders)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load your orders."));
  }, []);

  return (
    <div>
      <PageHeader title="Orders" subtitle="Orders placed, their hold state, and delivery status." />
      {error && <ErrorNote message={error} />}
      {orders === null && !error && <Spinner />}
      {orders?.length === 0 && (
        <Card>
          <p className="text-sm text-zinc-500">No orders yet.</p>
        </Card>
      )}
      <div className="flex flex-col gap-2">
        {orders?.map((order) => (
          <Link key={order.id} href={`/orders/${order.id}`}>
            <Card className="flex items-center justify-between transition-colors hover:border-zinc-400 dark:hover:border-zinc-600">
              <div>
                <div className="text-sm font-medium">{order.poNumber}</div>
                <div className="text-xs text-zinc-400">
                  {paise(order.amountPaise)} · {new Date(order.createdAt).toLocaleString("en-IN")}
                </div>
              </div>
              <div className="flex gap-2">
                {order.hold && <StatusBadge status={order.hold.state} />}
                <StatusBadge status={order.status} />
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
