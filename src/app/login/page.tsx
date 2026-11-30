"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api-client";
import { Button, Card, ErrorNote } from "@/components/ui";

type Step = "phone" | "otp";

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [devHint, setDevHint] = useState<string | null>(null);

  async function requestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post("/api/auth/otp/request", { phone: phone.trim() });
      setStep("otp");
      setDevHint(
        "Demo build: the OTP is printed to the server console (no SMS provider wired up) — check the terminal running `npm run dev`."
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send the code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await api.post<{ role: "BUYER" | "SUPPLIER" }>("/api/auth/otp/verify", {
        phone: phone.trim(),
        code: code.trim(),
      });
      router.push(user.role === "BUYER" ? "/buyer" : "/supplier");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not verify that code.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto mt-12 max-w-sm">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Sign in</h1>
      <p className="mb-6 text-sm text-zinc-500">
        Phone + one-time code — no password. Use any seeded buyer or supplier phone number.
      </p>
      <Card>
        {step === "phone" ? (
          <form onSubmit={requestOtp} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Phone number</span>
              <input
                data-testid="phone-input"
                type="tel"
                required
                autoFocus
                placeholder="+919000100000"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            {error && <ErrorNote message={error} />}
            <Button type="submit" disabled={busy} data-testid="request-otp-button">
              {busy ? "Sending…" : "Send code"}
            </Button>
          </form>
        ) : (
          <form onSubmit={verifyOtp} className="flex flex-col gap-3">
            {devHint && <p className="text-xs text-zinc-500">{devHint}</p>}
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">6-digit code</span>
              <input
                data-testid="otp-input"
                type="text"
                inputMode="numeric"
                required
                autoFocus
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="rounded-lg border border-zinc-300 px-3 py-2 text-sm tracking-widest outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </label>
            {error && <ErrorNote message={error} />}
            <div className="flex gap-2">
              <Button type="submit" disabled={busy} data-testid="verify-otp-button">
                {busy ? "Verifying…" : "Verify & sign in"}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setStep("phone")}>
                Back
              </Button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
