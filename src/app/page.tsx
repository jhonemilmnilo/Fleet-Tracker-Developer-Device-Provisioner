"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { loadSavedSession } from "@/lib/auth/session";

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    const saved = loadSavedSession();
    if (saved.jwt && saved.adminEmail) {
      router.replace("/provisioner");
    } else {
      router.replace("/login");
    }
  }, [router]);

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <p className="text-sm text-muted-foreground">Redirecting...</p>
    </main>
  );
}
