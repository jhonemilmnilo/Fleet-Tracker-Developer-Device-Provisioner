"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [signedOut, setSignedOut] = useState(false);
  const beforeSignOutRef = useRef(beforeSignOut);
  const redirectingRef = useRef(false);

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
    if (!hydrated || redirectingRef.current) return;
    if (!session) {
      redirectingRef.current = true;
      window.location.replace("/login");
      return;
    }
    consumeFlashToast();
  }, [hydrated, session]);

  const signOutAndRedirect = useCallback(
    async (toastMsg = "Signed out.", toastType: ToastVariant = "ok") => {
      if (redirectingRef.current) return;
      redirectingRef.current = true;
      setSignedOut(true);
      clearSavedSession();
      if (beforeSignOutRef.current) {
        try {
          await beforeSignOutRef.current();
        } catch {}
      }
      queueFlashToast(toastMsg, toastType);
      window.location.replace("/login");
    },
    [],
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
