"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/use-session";
import { Spinner } from "@/components/ui";

export default function Home() {
  const { user, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "anonymous") router.replace("/login");
    if (status === "authenticated" && user) {
      router.replace(user.role === "BUYER" ? "/buyer" : "/supplier");
    }
  }, [status, user, router]);

  return <Spinner />;
}
