"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  OrganizationSwitcher,
  SignInButton,
  SignUpButton,
  SignedIn,
  SignedOut,
  UserButton,
} from "@clerk/nextjs";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";

export function Header() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const isDashboard = pathname.startsWith("/dashboard");

  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
      <div className="container mx-auto flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-10">
          <Logo />
          {isHome && (
            <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">
              <a href="#features" className="hover:text-foreground transition-colors">Features</a>
              <a href="#security" className="hover:text-foreground transition-colors">Security</a>
              <a href="#how-it-works" className="hover:text-foreground transition-colors">How it works</a>
            </nav>
          )}
        </div>

        <div className="flex items-center gap-3">
          <SignedIn>
            {isDashboard ? (
              <OrganizationSwitcher
                afterSelectOrganizationUrl="/dashboard/files"
                afterSelectPersonalUrl="/dashboard/files"
                appearance={{ elements: { rootBox: "flex items-center" } }}
              />
            ) : (
              <Button asChild size="sm" className="gap-1.5">
                <Link href="/dashboard/files">
                  Open dashboard
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </Button>
            )}
            <UserButton afterSignOutUrl="/" />
          </SignedIn>
          <SignedOut>
            <SignInButton mode="modal" forceRedirectUrl="/dashboard/files">
              <Button variant="ghost" size="sm">Sign in</Button>
            </SignInButton>
            <SignUpButton mode="modal" forceRedirectUrl="/dashboard/files">
              <Button size="sm">Get started</Button>
            </SignUpButton>
          </SignedOut>
        </div>
      </div>
    </header>
  );
}
