import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Header } from "./header";
import ConvexClientProvider from "./ConvexClientProvider";
import { Toaster } from "@/components/ui/toaster";
const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "DandLY - End-to-end encrypted file storage",
  description: "Encrypted file storage for teams, with homomorphic encryption that lets the server compute on data it can't read. Created by EbenCode.",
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