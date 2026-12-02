"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { useOrganization } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { Building2, FolderOpen, HardDrive, Lock, LockOpen, ShieldCheck, ShieldOff, Star, Trash2, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/convex/_generated/api";
import { decrypt } from "@/lib/crypto/paillier";
import { Button } from "@/components/ui/button";
import { useEncryption } from "./encryption-provider";

const links = [
  { href: "/dashboard/files", label: "All files", icon: FolderOpen },
  { href: "/dashboard/favorites", label: "Favorites", icon: Star },
  { href: "/dashboard/trash", label: "Trash", icon: Trash2 },
];

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

/** Encryption status, lock button and storage used (summed homomorphically). */
function SecurityCard() {
  const { orgID, status, lock } = useEncryption();
  const storage = useQuery(
    api.encryption.getEncryptedStorageTotal,
    orgID && status.state === "unlocked" ? { orgID } : "skip",
  );

  // The server returns Enc(total size). Only the unlocked browser can decrypt it.
  const totalBytes = useMemo(() => {
    if (!storage || status.state !== "unlocked") return null;
    const { paillierPublicKey, paillierPrivateKey } = status.keys;
    return Number(decrypt(paillierPublicKey, paillierPrivateKey, storage.encryptedTotal));
  }, [storage, status]);

  if (status.state === "loading") return null;

  if (status.state === "not-set-up") {
    return (
      <div className="hidden md:flex items-center gap-3 rounded-xl border bg-white p-3 shadow-sm text-sm">
        <ShieldOff className="h-4 w-4 shrink-0 text-amber-600" />
        <span className="text-muted-foreground">Encryption not set up</span>
      </div>
    );
  }

  if (status.state === "locked") {
    return (
      <div className="hidden md:flex items-center gap-3 rounded-xl border bg-white p-3 shadow-sm text-sm">
        <Lock className="h-4 w-4 shrink-0 text-primary" />
        <span className="text-muted-foreground">Workspace locked</span>
      </div>
    );
  }

  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
          <ShieldCheck className="h-4 w-4" />
          Unlocked
        </div>
        <Button variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs" onClick={lock}>
          <LockOpen className="h-3.5 w-3.5" />
          Lock
        </Button>
      </div>
      <div className="mt-4 flex items-start gap-3">
        <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {totalBytes === null ? "…" : formatBytes(totalBytes)}
          </p>
          <p className="text-xs text-muted-foreground">
            {storage ? `${storage.fileCount} encrypted ${storage.fileCount === 1 ? "file" : "files"}` : "Storage used"}
          </p>
        </div>
      </div>
      <p className="mt-3 border-t pt-3 text-[11px] leading-relaxed text-muted-foreground">
        Total computed by the server on Paillier-encrypted sizes, decrypted only in your browser.
      </p>
    </div>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const { organization, isLoaded } = useOrganization();
  const WorkspaceIcon = organization ? Building2 : User;

  return (
    <div className="md:sticky md:top-24 flex flex-col gap-4">
      <div className="hidden md:flex items-center gap-3 rounded-xl border bg-white p-3 shadow-sm">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          <WorkspaceIcon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Workspace</p>
          <p className="truncate text-sm font-semibold">
            {!isLoaded ? "…" : organization?.name ?? "Personal"}
          </p>
        </div>
      </div>

      <nav className="flex md:flex-col gap-1 overflow-x-auto rounded-xl border bg-white p-2 shadow-sm">
        <p className="hidden md:block px-3 pt-1 pb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Library
        </p>
        {links.map(({ href, label, icon: Icon }) => {
          const isActive = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
                isActive
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-gray-100 hover:text-foreground",
              )}
            >
              <Icon className={cn("h-4 w-4", isActive && "text-primary")} />
              {label}
            </Link>
          );
        })}
      </nav>

      <SecurityCard />
    </div>
  );
}
