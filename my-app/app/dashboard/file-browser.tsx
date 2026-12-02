"use client";
import { useState } from "react";
import { useOrganization, useUser } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { FolderOpen, LucideIcon, Search, SearchX, Star, Trash2, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Input } from "@/components/ui/input";
import { FileCard } from "./file-card";
import { UploadButton } from "./upload-button";

type View = "all" | "favorites" | "trash";

const content: Record<View, { title: string; subtitle: string; emptyTitle: string; emptyText: string; icon: LucideIcon }> = {
  all: {
    title: "All files",
    subtitle: "Everything in this workspace.",
    emptyTitle: "No files yet",
    emptyText: "Upload your first file to get started. Images, PDFs, CSVs and Word documents are supported.",
    icon: FolderOpen,
  },
  favorites: {
    title: "Favorites",
    subtitle: "Files you've starred for quick access.",
    emptyTitle: "No favorites yet",
    emptyText: "Open a file's menu and choose Favorite to keep it here.",
    icon: Star,
  },
  trash: {
    title: "Trash",
    subtitle: "Restore files or delete them forever.",
    emptyTitle: "Trash is empty",
    emptyText: "Files you move to the trash will show up here.",
    icon: Trash2,
  },
};

function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-white px-6 py-20 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-primary">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">{text}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

function LoadingGrid() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border bg-white">
          <div className="aspect-[4/3] animate-pulse bg-gray-100" />
          <div className="space-y-3 p-4">
            <div className="h-4 w-2/3 animate-pulse rounded bg-gray-100" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-gray-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function FileBrowser({ view }: { view: View }) {
  const organization = useOrganization();
  const user = useUser();
  const [search, setSearch] = useState("");

  let orgID: string | undefined = undefined;
  if (organization.isLoaded && user.isLoaded) {
    orgID = organization.organization?.id ?? user.user?.id;
  }
  const files = useQuery(api.files.getFiles, orgID ? { orgID, view } : "skip");
  const page = content[view];

  const query = search.trim().toLowerCase();
  const visibleFiles = files?.filter((file) => file.name.toLowerCase().includes(query));

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">{page.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {page.subtitle}
            {files && files.length > 0 && ` · ${files.length} ${files.length === 1 ? "file" : "files"}`}
          </p>
        </div>
        {view !== "trash" && <UploadButton />}
      </div>

      {files && files.length > 0 && (
        <div className="relative mb-6 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files by name"
            className="h-10 bg-white pl-9 pr-9"
            aria-label="Search files"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {files === undefined && <LoadingGrid />}

      {files && files.length === 0 && (
        <EmptyState
          icon={page.icon}
          title={page.emptyTitle}
          text={page.emptyText}
          action={view === "all" ? <UploadButton /> : undefined}
        />
      )}

      {visibleFiles && files && files.length > 0 && visibleFiles.length === 0 && (
        <EmptyState icon={SearchX} title="No matching files" text={`Nothing matches "${search.trim()}". Try a different name.`} />
      )}

      {visibleFiles && visibleFiles.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5">
          {visibleFiles.map((file) => (
            <FileCard key={file._id} file={file} />
          ))}
        </div>
      )}
    </div>
  );
}
