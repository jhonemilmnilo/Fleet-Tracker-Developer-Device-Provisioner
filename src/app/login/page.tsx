"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { loginAdmin } from "@/lib/api/adminClient";
import {
  consumeFlashToast,
  loadSavedSession,
  queueFlashToast,
  saveSession,
  showToast,
} from "@/lib/auth/session";

const emptySubscribe = () => () => {};

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const existing = hydrated ? loadSavedSession() : {};
  const hasSession = Boolean(existing.jwt && existing.adminEmail);

  useEffect(() => {
    if (!hydrated) return;
    if (hasSession) {
      router.replace("/provisioner");
      return;
    }
    consumeFlashToast();
  }, [hasSession, hydrated, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    setLoading(true);
    try {
      const data = await loginAdmin(trimmedEmail, password);
      const adminEmail = data.adminEmail || trimmedEmail;
      saveSession(data.token!, adminEmail);
      queueFlashToast(`Signed in as ${data.displayName || adminEmail}`, "ok");
      router.replace("/provisioner");
    } catch (err) {
      saveSession(null, null);
      setPassword("");
      setLoading(false);
      const message = err instanceof Error ? err.message : "Sign in failed.";
      showToast(message, "err");
    }
  };

  if (!hydrated || hasSession) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm text-muted-foreground">Checking session...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2 text-center">
          <div className="flex justify-center">
            <Badge
              variant="outline"
              className="border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
            >
              Developer &amp; Admin Portal
            </Badge>
          </div>
          <CardTitle className="text-xl">Fleet Tracker Provisioner</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-4">
              <p className="text-center text-xs text-muted-foreground">
                Verifying credentials &amp; admin access...
              </p>
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="login-email">Admin / Developer Email</Label>
                <Input
                  id="login-email"
                  type="email"
                  required
                  placeholder="admin@example.com"
                  autoComplete="username"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="login-password">Password</Label>
                <Input
                  id="login-password"
                  type="password"
                  required
                  placeholder="••••••••"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                Sign In
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
