"use client";
import { useMemo } from "react";
import { useQuery } from "convex/react";
import { Calculator, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { decodeSigned, decrypt } from "@/lib/crypto/paillier";
import { fromFixedPoint } from "@/lib/csv";
import { useUnlockedKeys } from "./encryption-provider";

function shorten(hex: string) {
  return `${hex.slice(0, 18)}…${hex.slice(-8)}`;
}

function formatAverage(sum: bigint, decimals: number, count: number) {
  const average = Number(sum) / 10 ** decimals / count;
  return average.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

export function ColumnTotalsDialog({
  fileId,
  fileName,
  open,
  onOpenChange,
}: {
  fileId: Id<"files">;
  fileName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const keys = useUnlockedKeys();
  // The server computes each column's encrypted sum by multiplying ciphertexts.
  const columns = useQuery(api.encryption.getEncryptedColumnTotals, open ? { fileId } : "skip");

  // Only the browser, holding the private key, can turn those into real numbers.
  const results = useMemo(() => {
    if (!columns || !keys) return null;
    return columns.map((column) => {
      const sum = decodeSigned(
        keys.paillierPublicKey,
        decrypt(keys.paillierPublicKey, keys.paillierPrivateKey, column.encryptedSum),
      );
      return { ...column, sum };
    });
  }, [columns, keys]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-accent text-primary">
            <Calculator className="h-5 w-5" />
          </div>
          <DialogTitle className="text-xl">Encrypted column totals</DialogTitle>
          <DialogDescription>
            The server added up each column of &ldquo;{fileName}&rdquo; using Paillier homomorphic
            encryption, without decrypting any value. Your browser decrypted only the totals.
          </DialogDescription>
        </DialogHeader>

        {!keys && <p className="text-sm text-muted-foreground">Unlock the workspace to see the totals.</p>}

        {keys && columns === undefined && (
          <div className="flex items-center gap-2 py-8 justify-center text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" /> Computing on encrypted data…
          </div>
        )}

        {results && results.length === 0 && (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No numeric columns were found in this CSV.
          </p>
        )}

        {results && results.length > 0 && (
          <div className="space-y-6">
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Column</th>
                    <th className="px-4 py-2 font-medium text-right">Values</th>
                    <th className="px-4 py-2 font-medium text-right">Sum</th>
                    <th className="px-4 py-2 font-medium text-right">Average</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((column) => (
                    <tr key={column.columnIndex} className="border-t">
                      <td className="px-4 py-2 font-medium">{column.name}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{column.count}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{fromFixedPoint(column.sum, column.decimals)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatAverage(column.sum, column.decimals, column.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-lg bg-gray-50 p-4 text-xs">
              <p className="mb-2 font-semibold text-foreground">What the server actually sees ({results[0].name})</p>
              <dl className="space-y-1 font-mono text-muted-foreground">
                <div className="flex gap-2"><dt className="shrink-0">One stored value:</dt><dd className="truncate">{shorten(results[0].sampleCiphertext)}</dd></div>
                <div className="flex gap-2"><dt className="shrink-0">Computed sum:</dt><dd className="truncate">{shorten(results[0].encryptedSum)}</dd></div>
              </dl>
              <p className="mt-2 text-muted-foreground">
                Each value is a 4096-bit ciphertext. CSVs with more than 500 numeric cells are
                analysed on their first rows only.
              </p>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
