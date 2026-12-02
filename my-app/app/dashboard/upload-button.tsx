"use client";
import { useOrganization, useUser } from "@clerk/nextjs";
import { useState } from "react";
import { Loader, UploadIcon } from "lucide-react";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input";

import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { useToast } from "@/components/ui/use-toast";
import { ToastAction } from "@/components/ui/toast"
import { Doc } from "@/convex/_generated/dataModel";


const formSchema = z.object({
  title: z.string().min(1).max(200),
  file: z.custom<FileList>((val) => val instanceof FileList, "Required").refine((files) => files.length > 0, "Required"),
})


const mimeTypes: Record<string, Doc<"files">["type"]> = {
  "application/pdf": "pdf",
  "text/csv": "csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

function getSupportedFileType(mimeType: string): Doc<"files">["type"] | undefined {
  if (mimeType.startsWith("image/")) return "image";
  return mimeTypes[mimeType];
}


export function UploadButton() {
  const { toast } = useToast();
  const organization  = useOrganization();
  const user = useUser();

  const generateUploadUrl = useMutation(api.files.generateUploadUrl);
  

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      file: undefined,
    },
  });


const fileRef = form.register('file');

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if(!orgID) return;

    const file = values.file[0];
    const fileType = getSupportedFileType(file.type);

    if (!fileType) {
      toast({
        variant: "destructive",
        title: "Unsupported file type",
        description: "Please upload an image, PDF, CSV or DOCX file.",
      });
      return;
    }

    try {
      const postUrl = await generateUploadUrl();

      const result = await fetch(postUrl, {
        method: "POST",
        headers: {"Content-Type": file.type},
        body: file,
      });

      if (!result.ok) {
        throw new Error(`Upload failed with status ${result.status}`);
      }

      const { storageId } = await result.json();

      await createFile({name: values.title,  fileId:  storageId,  orgID, type: fileType})
      form.reset();
      setIsDialogOpen(false);
      toast({
        variant: "success",
        title: "File Uploaded!",
        description: `"${values.title}" is now available to everyone in this workspace.`,
      })

    } catch (err) {
      toast({
        variant: "destructive",
        title: "Uh oh! Something went wrong.",
        description: "File could not be uploaded.",
        action: <ToastAction altText="Try again">Try again</ToastAction>,
      })
    }

  }



  let orgID: string | undefined = undefined;
  if(organization.isLoaded && user.isLoaded) { 
    orgID = organization.organization?.id ?? user.user?.id   
  }
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const createFile = useMutation(api.files.createFile);
  return (
    <Dialog
      open={isDialogOpen}
      onOpenChange={(isOpen) => {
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
            Images, PDFs, CSVs and Word documents are supported. Everyone in this workspace will be able to see it.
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
            <Button type="submit" size="lg" disabled={form.formState.isSubmitting} className="w-full flex gap-2">
              {form.formState.isSubmitting && <Loader className="h-4 w-4 animate-spin" />}
              {form.formState.isSubmitting ? "Uploading…" : "Upload file"}
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
