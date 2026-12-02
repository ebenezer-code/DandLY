import { useEffect, useState } from "react";
import Image from "next/image";
import { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { useMutation } from "convex/react";
import {
  Calculator,
  Download,
  FileSpreadsheet,
  FileText,
  FileType2,
  Image as ImageIcon,
  Lock,
  LucideIcon,
  MoreVertical,
  ShieldCheck,
  Star,
  StarOff,
  Trash2,
  Undo2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/components/ui/use-toast";
import { api } from "@/convex/_generated/api";
import { Doc } from "@/convex/_generated/dataModel";
import { cn } from "@/lib/utils";
import { decryptBytes } from "@/lib/crypto/aes";
import { UnlockedKeys } from "@/lib/crypto/workspace-keys";
import { useUnlockedKeys } from "./encryption-provider";
import { ColumnTotalsDialog } from "./column-totals-dialog";

export type FileWithUrl = FunctionReturnType<typeof api.files.getFiles>[number];

const fileTypes: Record<Doc<"files">["type"], { label: string; icon: LucideIcon; color: string }> = {
  image: { label: "Image", icon: ImageIcon, color: "bg-violet-50 text-violet-600" },
  pdf: { label: "PDF", icon: FileText, color: "bg-rose-50 text-rose-600" },
  csv: { label: "CSV", icon: FileSpreadsheet, color: "bg-emerald-50 text-emerald-600" },
  docx: { label: "Word", icon: FileType2, color: "bg-sky-50 text-sky-600" },
};

function formatDate(timestamp: number) {
  return new Date(timestamp).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const extensions: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "application/pdf": "pdf",
  "text/csv": "csv",
  "application/vnd.ms-excel": "csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

/** Downloads the ciphertext from storage and decrypts it in the browser. */
async function decryptToBlob(file: FileWithUrl, keys: UnlockedKeys): Promise<Blob> {
  if (!file.url || !file.encryption) throw new Error("File is not encrypted");
  const response = await fetch(file.url);
  if (!response.ok) throw new Error(`Download failed with status ${response.status}`);
  const plain = await decryptBytes(keys.aesKey, file.encryption.iv, await response.arrayBuffer());
  return new Blob([plain], { type: file.encryption.mimeType });
}

async function downloadFile(file: FileWithUrl, keys: UnlockedKeys | null) {
  if (!file.encryption) {
    if (file.url) window.open(file.url, "_blank");
    return;
  }
  if (!keys) throw new Error("Unlock the workspace to download this file");

  const blob = await decryptToBlob(file, keys);
  const extension = extensions[file.encryption.mimeType] ?? file.type;
  const fileName = file.name.toLowerCase().endsWith(`.${extension}`) ? file.name : `${file.name}.${extension}`;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}

/** For encrypted images: decrypts the bytes and returns a temporary blob: URL for preview. */
function useDecryptedPreview(file: FileWithUrl, keys: UnlockedKeys | null) {
  // Results are tagged with the request they belong to, so a stale preview (e.g. after
  // locking the workspace) is ignored rather than having to be reset inside the effect.
  const [result, setResult] = useState<{ request: string; url: string | null; failed: boolean } | null>(null);
  const request = file.type === "image" && file.encryption && keys && file.url ? `${file._id}:${file.url}` : null;

  useEffect(() => {
    if (!request || !keys) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    decryptToBlob(file, keys)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setResult({ request, url: objectUrl, failed: false });
      })
      .catch(() => {
        if (!cancelled) setResult({ request, url: null, failed: true });
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // `file` is covered by `request` (its id and URL); re-running on every new object would re-decrypt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, keys]);

  const current = result?.request === request ? result : null;
  return { previewUrl: current?.url ?? null, failed: current?.failed ?? false };
}

function FileCardActions({ file }: { file: FileWithUrl }) {
  const keys = useUnlockedKeys();
  const [isTotalsOpen, setIsTotalsOpen] = useState(false);
  const deleteFile = useMutation(api.files.deleteFile);
  const restoreFile = useMutation(api.files.restoreFile);
  const deleteFilePermanently = useMutation(api.files.deleteFilePermanently);
  const toggleFavorite = useMutation(api.files.toggleFavorite);
  const { toast } = useToast();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  // Runs an action and shows a toast for success or failure.
  async function run(action: () => Promise<unknown>, successTitle: string) {
    try {
      await action();
      toast({ variant: "success", title: successTitle });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Something went wrong",
        description: err instanceof ConvexError ? String(err.data) : "Please try again.",
      });
    }
  }

  return (
    <>
      <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{file.name}&rdquo; forever?</AlertDialogTitle>
            <AlertDialogDescription>
              This can&apos;t be undone. The file will be permanently removed for everyone in this workspace.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => run(() => deleteFilePermanently({ fileId: file._id }), "File permanently deleted")}
            >
              Delete forever
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {file.type === "csv" && file.encryption && (
        <ColumnTotalsDialog
          fileId={file._id}
          fileName={file.name}
          open={isTotalsOpen}
          onOpenChange={setIsTotalsOpen}
        />
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label="File actions">
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {file.url && (
            <DropdownMenuItem
              className="gap-2 cursor-pointer"
              disabled={!!file.encryption && !keys}
              onClick={() => downloadFile(file, keys).catch((err) =>
                toast({ variant: "destructive", title: "Download failed", description: err.message }))}
            >
              <Download className="h-4 w-4" />
              {file.encryption && !keys ? "Unlock to download" : "Download"}
            </DropdownMenuItem>
          )}

          {file.type === "csv" && file.encryption && (
            <DropdownMenuItem
              className="gap-2 cursor-pointer"
              disabled={!keys}
              onClick={() => setIsTotalsOpen(true)}
            >
              <Calculator className="h-4 w-4" />
              Encrypted column totals
            </DropdownMenuItem>
          )}

          {!file.isDeleted && (
            <DropdownMenuItem
              className="gap-2 cursor-pointer"
              onClick={() => run(
                () => toggleFavorite({ fileId: file._id }),
                file.isFavorite ? "Removed from favorites" : "Added to favorites",
              )}
            >
              {file.isFavorite ? <StarOff className="h-4 w-4" /> : <Star className="h-4 w-4" />}
              {file.isFavorite ? "Remove from favorites" : "Add to favorites"}
            </DropdownMenuItem>
          )}

          {file.canManage && !file.isDeleted && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="gap-2 cursor-pointer text-red-600 focus:text-red-600"
                onClick={() => run(() => deleteFile({ fileId: file._id }), "File moved to trash")}
              >
                <Trash2 className="h-4 w-4" />
                Move to trash
              </DropdownMenuItem>
            </>
          )}

          {file.canManage && file.isDeleted && (
            <>
              <DropdownMenuItem
                className="gap-2 cursor-pointer"
                onClick={() => run(() => restoreFile({ fileId: file._id }), "File restored")}
              >
                <Undo2 className="h-4 w-4" />
                Restore
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="gap-2 cursor-pointer text-red-600 focus:text-red-600"
                onClick={() => setIsConfirmOpen(true)}
              >
                <Trash2 className="h-4 w-4" />
                Delete forever
              </DropdownMenuItem>
            </>
          )}

          {file.isDeleted && !file.canManage && (
            <DropdownMenuItem disabled className="text-xs">
              Only the uploader or an admin can restore this file
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

export function FileCard({ file }: { file: FileWithUrl }) {
  const { toast } = useToast();
  const keys = useUnlockedKeys();
  const { previewUrl, failed } = useDecryptedPreview(file, keys);
  const type = fileTypes[file.type];
  const TypeIcon = type.icon;
  const isLocked = !!file.encryption && !keys;
  // Plain (pre-encryption) images can use the storage URL directly; encrypted ones need decrypting.
  const imageSrc = file.type === "image" ? (file.encryption ? previewUrl : file.url) : null;

  function openFile() {
    downloadFile(file, keys).catch((err) =>
      toast({ variant: "destructive", title: "Couldn't open file", description: err.message }));
  }

  return (
    <div
      className={cn(
        "group flex flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-gray-200/80",
        file.isDeleted && "opacity-75",
      )}
    >
      <button
        type="button"
        onClick={openFile}
        disabled={!file.url || isLocked}
        className="relative aspect-[4/3] overflow-hidden border-b bg-gray-50 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Open ${file.name}`}
      >
        {imageSrc && file.encryption ? (
          // Decrypted blob: URLs can't go through next/image's optimizer.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt={file.name}
            src={imageSrc}
            className={cn(
              "absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]",
              file.isDeleted && "grayscale",
            )}
          />
        ) : imageSrc ? (
          <Image
            alt={file.name}
            src={imageSrc}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, (max-width: 1536px) 33vw, 25vw"
            className={cn(
              "object-cover transition-transform duration-300 group-hover:scale-[1.03]",
              file.isDeleted && "grayscale",
            )}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3">
            <div className={cn("flex h-16 w-16 items-center justify-center rounded-2xl", type.color)}>
              {isLocked ? <Lock className="h-7 w-7" /> : <TypeIcon className="h-8 w-8" />}
            </div>
            {isLocked && <span className="text-xs font-medium text-muted-foreground">Locked</span>}
            {failed && <span className="text-xs font-medium text-destructive">Couldn&apos;t decrypt preview</span>}
          </div>
        )}

        {file.isFavorite && !file.isDeleted && (
          <span className="absolute left-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 shadow-sm backdrop-blur">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start gap-3">
          <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", type.color)}>
            <TypeIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium leading-tight" title={file.name}>
              {file.name}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              {type.label} · {formatDate(file._creationTime)}
            </p>
            {file.encryption ? (
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                <ShieldCheck className="h-3 w-3" /> End-to-end encrypted
              </span>
            ) : (
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
                Not encrypted
              </span>
            )}
          </div>
          <FileCardActions file={file} />
        </div>

        <div className="mt-4 flex items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
          {file.uploader.image ? (
            <Image alt="" src={file.uploader.image} width={20} height={20} className="rounded-full" />
          ) : (
            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-gray-200 text-[10px] font-semibold text-gray-600">
              {file.uploader.name.charAt(0).toUpperCase()}
            </div>
          )}
          <span className="truncate">Uploaded by {file.uploader.name}</span>
        </div>
      </div>
    </div>
  );
}
