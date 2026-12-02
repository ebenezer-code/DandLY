import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Header } from "./header";
import ConvexClientProvider from "./ConvexClientProvider";
import { Toaster } from "@/components/ui/toaster";
const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "DandLY - File storage for teams",
  description: "Upload, organize and share files with your organization. Created by EbenCode.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    
      <html lang="en">
        <body className= {inter.className}>
        <ConvexClientProvider>
          <Toaster/>
          <Header />
              {children}
        </ConvexClientProvider>
        </body>
      </html>
   
  )
}