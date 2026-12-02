"use client";
import { FormEvent, useState } from "react";
import { ConvexError } from "convex/values";
import { KeyRound, Loader2, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { WrongPassphraseError } from "@/lib/crypto/workspace-keys";
import { useEncryption } from "./encryption-provider";

const MIN_PASSPHRASE_LENGTH = 10;

function SetUpDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { setUp } = useEncryption();
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
      return setError(`Use at least ${MIN_PASSPHRASE_LENGTH} characters.`);
    }
    if (passphrase !== confirm) return setError("The passphrases don't match.");
    if (!acknowledged) return setError("Please confirm you understand the passphrase can't be recovered.");

    setIsWorking(true);
    try {
      await setUp(passphrase);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof ConvexError ? String(err.data) : "Something went wrong. Please try again.");
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !isWorking && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-accent text-primary">
            <KeyRound className="h-5 w-5" />
          </div>
          <DialogTitle className="text-xl">Set up end-to-end encryption</DialogTitle>
          <DialogDescription>
            Choose a passphrase for this workspace. Files are encrypted in your browser before upload,
            and only people with the passphrase can open them.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="passphrase">Passphrase</Label>
            <Input id="passphrase" type="password" autoComplete="new-password" className="h-10"
              value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm">Confirm passphrase</Label>
            <Input id="confirm" type="password" autoComplete="new-password" className="h-10"
              value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
          <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-amber-600"
              checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
            <span>
              I understand that <strong>if this passphrase is lost, the files can&apos;t be recovered</strong>, not
              even by DandLY. Teammates will need it to open files.
            </span>
          </label>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" size="lg" className="w-full gap-2" disabled={isWorking}>
            {isWorking && <Loader2 className="h-4 w-4 animate-spin" />}
            {isWorking ? "Generating keys…" : "Create encryption keys"}
          </Button>
          {isWorking && (
            <p className="text-center text-xs text-muted-foreground">
              Generating a 2048-bit Paillier key pair. This can take a few seconds.
            </p>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}

function UnlockForm() {
  const { unlock } = useEncryption();
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsWorking(true);
    try {
      await unlock(passphrase);
      setPassphrase("");
    } catch (err) {
      setError(err instanceof WrongPassphraseError ? "Incorrect passphrase. Please try again." : "Could not unlock. Please try again.");
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
      <Input type="password" placeholder="Workspace passphrase" autoComplete="current-password"
        className="h-10 bg-white sm:w-64" aria-label="Workspace passphrase"
        value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
      <Button type="submit" className="h-10 gap-2" disabled={isWorking || !passphrase}>
        {isWorking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
        Unlock
      </Button>
      {error && <p className="text-sm text-destructive sm:self-center">{error}</p>}
    </form>
  );
}

/** Shown above the file list whenever the workspace needs setting up or unlocking. */
export function EncryptionPanel() {
  const { status } = useEncryption();
  const [isSetUpOpen, setIsSetUpOpen] = useState(false);

  if (status.state === "loading" || status.state === "unlocked") return null;

  if (status.state === "locked") {
    return (
      <div className="mb-6 flex flex-col gap-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-primary shadow-sm">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold">This workspace is locked</p>
            <p className="text-sm text-muted-foreground">
              Enter the passphrase to view, upload and download encrypted files.
            </p>
          </div>
        </div>
        <UnlockForm />
      </div>
    );
  }

  return (
    <div className="mb-6 flex flex-col gap-4 rounded-xl border border-amber-200 bg-amber-50/70 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-amber-600 shadow-sm">
          {status.canSetUp ? <ShieldCheck className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}
        </div>
        <div>
          <p className="font-semibold">End-to-end encryption isn&apos;t set up yet</p>
          <p className="text-sm text-muted-foreground">
            {status.canSetUp
              ? "Set a passphrase to start uploading. Files will be encrypted before they leave your browser."
              : "An admin of this workspace needs to set it up before files can be uploaded."}
          </p>
        </div>
      </div>
      {status.canSetUp && (
        <>
          <Button className="gap-2 shrink-0" onClick={() => setIsSetUpOpen(true)}>
            <KeyRound className="h-4 w-4" />
            Set up encryption
          </Button>
          <SetUpDialog open={isSetUpOpen} onOpenChange={setIsSetUpOpen} />
        </>
      )}
    </div>
  );
}
