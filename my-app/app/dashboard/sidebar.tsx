"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOrganization } from "@clerk/nextjs";
import { Building2, FolderOpen, Star, Trash2, User } from "lucide-react";
import { cn } from "@/lib/utils";

const links = [
  { href: "/dashboard/files", label: "All files", icon: FolderOpen },
  { href: "/dashboard/favorites", label: "Favorites", icon: Star },
  { href: "/dashboard/trash", label: "Trash", icon: Trash2 },
];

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
    </div>
  );
}
