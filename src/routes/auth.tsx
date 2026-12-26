import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, Mail } from "lucide-react";
import { toast } from "sonner";

import { DataRain } from "@/components/DataRain";
import { Wordmark } from "@/components/Wordmark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { takeReturnPath, useAuth } from "@/hooks/use-auth";
import { ApiError, apiFetch } from "@/lib/api";

const RESEND_COOLDOWN_SECONDS = 60;

function isEmailNotVerifiedError(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.status !== 403) return false;
  if (typeof err.details === "object" && err.details !== null && "code" in err.details) {
    return (err.details as { code?: unknown }).code === "EMAIL_NOT_VERIFIED";
  }
  return false;
}

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Marginalia" },
      { name: "description", content: "Sign in to Marginalia to keep private notes as you read." },
      { property: "og:title", content: "Sign in — Marginalia" },
      { property: "og:description", content: "Sign in to Marginalia to keep private notes as you read." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading, signIn, signUp } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [unverifiedMessage, setUnverifiedMessage] = useState<string | null>(null);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  useEffect(() => {
    if (loading || !user) return;
    const back = takeReturnPath();
    if (back) navigate({ href: back, replace: true });
    else navigate({ to: "/studio", replace: true });
  }, [loading, user, navigate]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  async function handleResendVerification(targetEmail: string) {
    if (resendBusy || resendCooldown > 0) return;
    setResendBusy(true);
    setResendNotice(null);
    try {
      const res = await apiFetch<{ status: string; message?: string }>(
        "/auth/resend-verification",
        {
          method: "POST",
          body: { email: targetEmail },
          token: null,
        },
      );
      const message =
        res.message ||
        "If an unverified account exists for that email, a new verification link has been sent.";
      setResendNotice(message);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      toast.success("Verification email requested");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not resend verification email");
    } finally {
      setResendBusy(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setUnverifiedEmail(null);
    setUnverifiedMessage(null);
    setResendNotice(null);
    try {
      if (mode === "signin") {
        await signIn(email, password);
        toast.success("Signed in successfully");
      } else {
        const submittedEmail = email.trim();
        await signUp(submittedEmail, password);
        setPassword("");
        setPendingVerificationEmail(submittedEmail);
        setResendCooldown(RESEND_COOLDOWN_SECONDS);
      }
    } catch (err) {
      if (mode === "signin" && isEmailNotVerifiedError(err)) {
        const msg =
          err instanceof Error
            ? err.message
            : "Please verify your email address before signing in.";
        setUnverifiedEmail(email.trim());
        setUnverifiedMessage(msg);
      } else {
        toast.error(err instanceof Error ? err.message : "Something went wrong");
      }
    } finally {
      setBusy(false);
    }
  }

  function backToSignIn() {
    setPendingVerificationEmail(null);
    setUnverifiedEmail(null);
    setUnverifiedMessage(null);
    setResendNotice(null);
    setMode("signin");
  }

  if (pendingVerificationEmail) {
    return (
      <div className="relative isolate flex min-h-screen flex-col items-center justify-center px-6">
        <DataRain constellation={false} opacity={0.7} />
        <div className="pointer-events-none fixed inset-0 vignette" />
        <Link to="/" className="relative z-10 mb-10">
          <Wordmark className="text-5xl" />
        </Link>
        <div className="relative z-10 w-full max-w-sm rounded-2xl border border-border bg-card/70 p-7 text-center shadow-panel backdrop-blur">
          <Mail className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
          <h1 className="mt-4 font-serif text-2xl italic">check your email</h1>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            We sent a verification link to{" "}
            <span className="font-medium text-foreground">{pendingVerificationEmail}</span>. Click
            the link to verify your account before signing in.
          </p>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Don&apos;t see it? Check your Spam or Promotions folder.
          </p>

          {resendNotice && (
            <p className="mt-4 rounded-lg border border-border bg-background/60 p-2.5 text-[11px] text-foreground">
              {resendNotice}
            </p>
          )}

          <div className="mt-6 grid gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={resendBusy || resendCooldown > 0}
              onClick={() => void handleResendVerification(pendingVerificationEmail)}
              className="h-10"
            >
              {resendBusy
                ? "Sending…"
                : resendCooldown > 0
                  ? `Resend verification email (${resendCooldown}s)`
                  : "Resend verification email"}
            </Button>
            <Button type="button" onClick={backToSignIn} className="h-10">
              Back to sign in
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative isolate flex min-h-screen flex-col items-center justify-center px-6">
      <DataRain constellation={false} opacity={0.7} />
      <div className="pointer-events-none fixed inset-0 vignette" />
      <Link to="/" className="relative z-10 mb-10">
        <Wordmark className="text-5xl" />
      </Link>
      <div className="relative z-10 w-full max-w-sm rounded-2xl border border-border bg-card/70 p-7 shadow-panel backdrop-blur">
        <h1 className="font-serif text-2xl italic">
          {mode === "signin" ? "welcome back" : "create an account"}
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Reading is open to everyone. Sign in to keep your own private notes on each piece.
        </p>
        <form onSubmit={onSubmit} className="mt-6 grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (unverifiedEmail) {
                  setUnverifiedEmail(null);
                  setUnverifiedMessage(null);
                  setResendNotice(null);
                }
              }}
            />
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              {mode === "signin" && (
                <Link
                  to="/forgot-password"
                  className="text-[11px] text-muted-foreground hover:text-primary"
                >
                  Forgot password?
                </Link>
              )}
            </div>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {unverifiedEmail && unverifiedMessage && (
            <div
              role="alert"
              className="grid gap-2 rounded-lg border border-border bg-background/60 p-3 text-xs"
            >
              <p className="text-destructive">{unverifiedMessage}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={resendBusy || resendCooldown > 0}
                onClick={() => void handleResendVerification(unverifiedEmail)}
                className="w-full"
              >
                {resendBusy
                  ? "Sending…"
                  : resendCooldown > 0
                    ? `Resend verification email (${resendCooldown}s)`
                    : "Resend verification email"}
              </Button>
              {resendNotice && (
                <p className="text-[11px] text-muted-foreground">{resendNotice}</p>
              )}
            </div>
          )}

          <Button type="submit" disabled={busy} className="h-10">
            {busy ? "…" : mode === "signin" ? "Sign in" : "Create account"}
          </Button>
        </form>
        <button
          type="button"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setUnverifiedEmail(null);
            setUnverifiedMessage(null);
            setResendNotice(null);
          }}
          className="mt-5 w-full text-center text-xs text-muted-foreground hover:text-primary"
        >
          {mode === "signin" ? "First time here? Create an account" : "Already have an account? Sign in"}
        </button>
      </div>
    </div>
  );
}
