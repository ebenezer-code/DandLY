"use client";
import { createContext, ReactNode, useCallback, useContext, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { createWorkspaceKeys, UnlockedKeys, unlockWorkspaceKeys } from "@/lib/crypto/workspace-keys";
import { useOrgId } from "./use-org-id";

type EncryptionStatus =
  | { state: "loading" }
  | { state: "not-set-up"; canSetUp: boolean }
  | { state: "locked" }
  | { state: "unlocked"; keys: UnlockedKeys };

type EncryptionContextValue = {
  orgID: string | undefined;
  status: EncryptionStatus;
  setUp: (passphrase: string) => Promise<void>;
  unlock: (passphrase: string) => Promise<void>;
  lock: () => void;
};

const EncryptionContext = createContext<EncryptionContextValue | null>(null);

/**
 * Holds each workspace's unlocked keys in memory only (never in storage), so keys are
 * forgotten on reload, on sign-out, or when the user clicks Lock.
 */
export function EncryptionProvider({ children }: { children: ReactNode }) {
  const orgID = useOrgId();
  const workspace = useQuery(api.encryption.getWorkspaceKeys, orgID ? { orgID } : "skip");
  const saveKeys = useMutation(api.encryption.setUpWorkspaceEncryption);
  const [unlocked, setUnlocked] = useState<Record<string, UnlockedKeys>>({});

  let status: EncryptionStatus = { state: "loading" };
  if (orgID && unlocked[orgID]) status = { state: "unlocked", keys: unlocked[orgID] };
  else if (workspace?.status === "not-set-up") status = { state: "not-set-up", canSetUp: workspace.canSetUp };
  else if (workspace?.status === "ready") status = { state: "locked" };

  const setUp = useCallback(async (passphrase: string) => {
    if (!orgID) return;
    // Let the UI paint its "working" state before the CPU-heavy key generation starts.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const { stored, unlocked: keys } = await createWorkspaceKeys(passphrase);
    await saveKeys({ orgID, ...stored });
    setUnlocked((prev) => ({ ...prev, [orgID]: keys }));
  }, [orgID, saveKeys]);

  const unlock = useCallback(async (passphrase: string) => {
    if (!orgID || workspace?.status !== "ready") return;
    const keys = await unlockWorkspaceKeys(workspace.keys, passphrase);
    setUnlocked((prev) => ({ ...prev, [orgID]: keys }));
  }, [orgID, workspace]);

  const lock = useCallback(() => {
    if (!orgID) return;
    setUnlocked((prev) => {
      const next = { ...prev };
      delete next[orgID];
      return next;
    });
  }, [orgID]);

  return (
    <EncryptionContext.Provider value={{ orgID, status, setUp, unlock, lock }}>
      {children}
    </EncryptionContext.Provider>
  );
}

export function useEncryption() {
  const value = useContext(EncryptionContext);
  if (!value) throw new Error("useEncryption must be used inside EncryptionProvider");
  return value;
}

/** The unlocked keys for the current workspace, or null. */
export function useUnlockedKeys(): UnlockedKeys | null {
  const { status } = useEncryption();
  return status.state === "unlocked" ? status.keys : null;
}
