"use client";

import { useEffect } from "react";
import { loadSavedSession } from "@/lib/auth/session";

export default function HomePage() {
  useEffect(() => {
    const saved = loadSavedSession();
    if (saved.jwt && saved.adminEmail) {
      window.location.replace("/provisioner");
    } else {
      window.location.replace("/login");
    }
  }, []);

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <p className="text-sm text-muted-foreground">Redirecting...</p>
    </main>
  );
}
