"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "@/lib/use-session";
import { api } from "@/lib/api-client";

export function Header() {
  const { user, status } = useSession();
  const pathname = usePathname();
  const router = useRouter();

  if (pathname === "/login") return null;

  async function logout() {
    await api.post("/api/auth/logout");
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/90 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
      <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
        <Link href="/" className="text-sm font-semibold tracking-tight">
          CAP‑G02 Sourcing
        </Link>
        {status === "authenticated" && user && (
          <nav className="flex items-center gap-4 text-sm">
            {user.role === "BUYER" && (
              <Link href="/buyer" className="text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white">
                RFQs
              </Link>
            )}
            {user.role === "SUPPLIER" && (
              <Link href="/supplier" className="text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white">
                Invites
              </Link>
            )}
            <Link href="/orders" className="text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white">
              Orders
            </Link>
            <span className="hidden text-zinc-400 sm:inline">
              {user.name} · {user.role === "BUYER" ? "Buyer" : "Supplier"}
            </span>
            <button
              onClick={logout}
              data-testid="logout-button"
              className="rounded-lg bg-zinc-100 px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              Log out
            </button>
          </nav>
        )}
      </div>
    </header>
  );
}
