"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api-client";

export interface SessionUser {
  id: string;
  role: "BUYER" | "SUPPLIER";
  name: string;
}

/** Client hook for the signed-in user. `status` starts "loading", then settles to "authenticated" or "anonymous". */
export function useSession() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [status, setStatus] = useState<"loading" | "authenticated" | "anonymous">("loading");

  useEffect(() => {
    let cancelled = false;
    api
      .get<SessionUser>("/api/auth/session")
      .then((u) => {
        if (!cancelled) {
          setUser(u);
          setStatus("authenticated");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          setStatus("anonymous");
        } else {
          setStatus("anonymous");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { user, status };
}
