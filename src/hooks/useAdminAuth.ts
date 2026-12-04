"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { UnauthorizedError } from "@/lib/api/adminClient";
import {
  clearSavedSession,
  consumeFlashToast,
  loadSavedSession,
  queueFlashToast,
} from "@/lib/auth/session";
import type { AdminSession, ToastVariant } from "@/types/auth";

const emptySubscribe = () => () => {};

export function useAdminAuth(beforeSignOut?: () => Promise<void>) {
  const router = useRouter();
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [signedOut, setSignedOut] = useState(false);
  const beforeSignOutRef = useRef(beforeSignOut);

  useEffect(() => {
    beforeSignOutRef.current = beforeSignOut;
  }, [beforeSignOut]);

  const session = useMemo<AdminSession | null>(() => {
    const saved = hydrated && !signedOut ? loadSavedSession() : {};
    return saved.jwt && saved.adminEmail
      ? { jwt: saved.jwt, adminEmail: saved.adminEmail }
      : null;
  }, [hydrated, signedOut]);

  useEffect(() => {
    if (!hydrated) return;
    if (!session) {
      router.replace("/login");
      return;
    }
    consumeFlashToast();
  }, [hydrated, router, session]);

  const signOutAndRedirect = useCallback(
    async (toastMsg = "Signed out.", toastType: ToastVariant = "ok") => {
      setSignedOut(true);
      clearSavedSession();
      if (beforeSignOutRef.current) {
        try {
          await beforeSignOutRef.current();
        } catch {}
      }
      queueFlashToast(toastMsg, toastType);
      router.replace("/login");
    },
    [router],
  );

  const handleApiError = useCallback(
    async (err: unknown): Promise<boolean> => {
      if (err instanceof UnauthorizedError) {
        await signOutAndRedirect("Session expired — please sign in again.", "warn");
        return true;
      }
      return false;
    },
    [signOutAndRedirect],
  );

  return {
    session,
    checked: hydrated && Boolean(session),
    signOutAndRedirect,
    handleApiError,
  };
}
