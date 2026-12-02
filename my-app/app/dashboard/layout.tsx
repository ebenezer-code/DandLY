import { ReactNode } from "react";
import { Sidebar } from "./sidebar";
import { EncryptionProvider } from "./encryption-provider";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <EncryptionProvider>
      <div className="min-h-[calc(100vh-4rem)] bg-gray-50/70">
        <div className="container mx-auto flex flex-col md:flex-row gap-6 md:gap-8 py-6 md:py-10">
          <aside className="md:w-60 shrink-0">
            <Sidebar />
          </aside>
          <main className="flex-1 min-w-0">{children}</main>
        </div>
      </div>
    </EncryptionProvider>
  );
}
