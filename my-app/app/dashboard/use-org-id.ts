"use client";
import { useOrganization, useUser } from "@clerk/nextjs";

/** The current workspace id: the selected organization, or the user's personal space. */
export function useOrgId(): string | undefined {
  const organization = useOrganization();
  const user = useUser();
  if (!organization.isLoaded || !user.isLoaded) return undefined;
  return organization.organization?.id ?? user.user?.id;
}
