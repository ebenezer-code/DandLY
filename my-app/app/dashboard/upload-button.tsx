"use client";
import { useState } from "react";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, Lock, UploadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { api } from "@/convex/_generated/api";
import { Doc } from "@/convex/_generated/dataModel";
import { encryptBytes } from "@/lib/crypto/aes";
import { createFastEncryptor, encodeSigned } from "@/lib/crypto/paillier";
import { UnlockedKeys } from "@/lib/crypto/workspace-keys";
import { extractNumericColumns } from "@/lib/csv";
import { useEncryption } from "./encryption-provider";

const formSchema = z.object({
  title: z.string().min(1, "Please enter a title").max(200),
  file: z
    .custom<FileList>((val) => val instanceof FileList, "Please choose a file")
    .refine((files) => files.length > 0, "Please choose a file"),
});

const mimeTypes: Record<string, Doc<"files">["type"]> = {
  "application/pdf": "pdf",
  "text/csv": "csv",
  "application/vnd.ms-excel": "csv", // some systems label .csv files this way
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

function getSupportedFileType(file: File): Doc<"files">["type"] | undefined {
  if (file.type.startsWith("image/")) return "image";
  if (file.name.toLowerCase().endsWith(".csv")) return "csv";
  return mimeTypes[file.type];
}

/** Lets the browser repaint (progress text) between chunks of heavy work. */
const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Encrypts a file entirely in the browser:
 *  - the bytes with AES-256-GCM,
 *  - the size with Paillier (so the server can total storage without seeing sizes),
 *  - for CSVs, each numeric cell with Paillier (so the server can sum columns).
 */
async function encryptForUpload(
  file: File,
  type: Doc<"files">["type"],
  keys: UnlockedKeys,
  onProgress: (message: string) => void,
) {
  const paillierEncrypt = createFastEncryptor(keys.paillierPublicKey, keys.paillierPrivateKey);
  const bytes = await file.arrayBuffer();

  onProgress("Encrypting file…");
  await nextFrame();
  const { iv, ciphertext } = await encryptBytes(keys.aesKey, bytes);
  const encryptedSize = paillierEncrypt(BigInt(file.size));

  let encryptedColumns: { columnIndex: number; name: string; decimals: number; values: string[] }[] | undefined;
  if (type === "csv") {
    const { columns } = extractNumericColumns(new TextDecoder().decode(bytes));
    const total = columns.reduce((sum, column) => sum + column.values.length, 0);
    let done = 0;
    encryptedColumns = [];
    for (const column of columns) {
      const values: string[] = [];
      for (const value of column.values) {
        values.push(paillierEncrypt(encodeSigned(keys.paillierPublicKey, value)));
        done++;
        if (done % 10 === 0) {
          onProgress(`Encrypting CSV values with Paillier… ${done}/${total}`);
          await nextFrame();
        }
      }
      encryptedColumns.push({ columnIndex: column.index, name: column.name, decimals: column.decimals, values });
    }
  }

  return {
    ciphertext,
    encryption: { iv, mimeType: file.type || "application/octet-stream", encryptedSize },
    encryptedColumns,
  };
}

export function UploadButton() {
  const { toast } = useToast();
  const { orgID, status } = useEncryption();
  const generateUploadUrl = useMutation(api.files.generateUploadUrl);
  const createFile = useMutation(api.files.createFile);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { title: "", file: undefined },
  });
  const fileRef = form.register("file");

  const keys = status.state === "unlocked" ? status.keys : null;

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!orgID || !keys) return;

    const file = values.file[0];
    const fileType = getSupportedFileType(file);
    if (!fileType) {
      toast({
        variant: "destructive",
        title: "Unsupported file type",
        description: "Please upload an image, PDF, CSV or DOCX file.",
      });
      return;
    }

    try {
      const { ciphertext, encryption, encryptedColumns } = await encryptForUpload(file, fileType, keys, setProgress);

      setProgress("Uploading encrypted file…");
      const postUrl = await generateUploadUrl({ orgID });
      const result = await fetch(postUrl, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: ciphertext,
      });
      if (!result.ok) {
        throw new Error(`Upload failed with status ${result.status}`);
      }
      const { storageId } = await result.json();

      await createFile({ name: values.title, fileId: storageId, orgID, type: fileType, encryption, encryptedColumns });

      form.reset();
      setIsDialogOpen(false);
      toast({
        variant: "success",
        title: "File encrypted and uploaded",
        description: `"${values.title}" is available to everyone with the workspace passphrase.`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Upload failed",
        description: err instanceof ConvexError ? String(err.data) : "The file could not be uploaded. Please try again.",
      });
    } finally {
      setProgress(null);
    }
  }

  if (!keys) {
    return (
      <Button disabled className="flex gap-2" title="Unlock or set up encryption to upload">
        <Lock className="w-4 h-4" />
        Upload file
      </Button>
    );
  }

  const isSubmitting = form.formState.isSubmitting;

  return (
    <Dialog
      open={isDialogOpen}
      onOpenChange={(isOpen) => {
        if (isSubmitting) return; // don't close mid-encryption
        setIsDialogOpen(isOpen);
        form.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button className="flex gap-2 shadow-sm shadow-indigo-500/25">
          <UploadIcon className="w-4 h-4" />
          Upload file
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-accent text-primary">
            <UploadIcon className="h-5 w-5" />
          </div>
          <DialogTitle className="text-xl">Upload a file</DialogTitle>
          <DialogDescription>
            Images, PDFs, CSVs and Word documents are supported. The file is encrypted in your
            browser before it&apos;s uploaded.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Title</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Project proposal" className="h-10" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="file"
              render={() => (
                <FormItem>
                  <FormLabel>File</FormLabel>
                  <FormControl>
                    <Input
                      type="file"
                      accept="image/*,.pdf,.csv,.docx"
                      className="h-auto cursor-pointer py-2 file:mr-4 file:cursor-pointer file:rounded-md file:bg-accent file:px-3 file:py-1.5 file:text-accent-foreground hover:file:bg-indigo-100"
                      {...fileRef}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" size="lg" disabled={isSubmitting} className="w-full flex gap-2">
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSubmitting ? progress ?? "Working…" : "Encrypt and upload"}
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
