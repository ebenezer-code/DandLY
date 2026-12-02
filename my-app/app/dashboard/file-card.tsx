import { useState } from "react";
import Image from "next/image";
import { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { useMutation } from "convex/react";
import {
  Download,
  FileSpreadsheet,
  FileText,
  FileType2,
  Image as ImageIcon,
  LucideIcon,
  MoreVertical,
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

function FileCardActions({ file }: { file: FileWithUrl }) {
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

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label="File actions">
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {file.url && (
            <DropdownMenuItem className="gap-2 cursor-pointer" onClick={() => window.open(file.url!, "_blank")}>
              <Download className="h-4 w-4" />
              Download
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
  const type = fileTypes[file.type];
  const TypeIcon = type.icon;

  return (
    <div
      className={cn(
        "group flex flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-gray-200/80",
        file.isDeleted && "opacity-75",
      )}
    >
      <button
        type="button"
        onClick={() => file.url && window.open(file.url, "_blank")}
        disabled={!file.url}
        className="relative aspect-[4/3] overflow-hidden border-b bg-gray-50 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Open ${file.name}`}
      >
        {file.type === "image" && file.url ? (
          <Image
            alt={file.name}
            src={file.url}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, (max-width: 1536px) 33vw, 25vw"
            className={cn(
              "object-cover transition-transform duration-300 group-hover:scale-[1.03]",
              file.isDeleted && "grayscale",
            )}
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <div className={cn("flex h-16 w-16 items-center justify-center rounded-2xl", type.color)}>
              <TypeIcon className="h-8 w-8" />
            </div>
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
            <p className="mt-1 text-xs text-muted-foreground">
              {type.label} · {formatDate(file._creationTime)}
            </p>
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
