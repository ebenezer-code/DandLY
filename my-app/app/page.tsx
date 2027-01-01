import Link from "next/link";
import {
  Show,
  SignInButton,
  SignUpButton,
} from "@clerk/nextjs";
import {
  ArrowRight,
  Calculator,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FileType2,
  Image as ImageIcon,
  KeyRound,
  Lock,
  ShieldCheck,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";

const features = [
  {
    icon: Lock,
    title: "End-to-end encrypted",
    text: "Files are encrypted with AES-256 in your browser before upload. The server stores only encrypted file contents.",
    color: "bg-indigo-50 text-indigo-600",
  },
  {
    icon: Calculator,
    title: "Compute on encrypted data",
    text: "Paillier homomorphic encryption lets the server total your CSV columns and storage without seeing a single value.",
    color: "bg-violet-50 text-violet-600",
  },
  {
    icon: Users,
    title: "Built for teams",
    text: "Create an organization and share one workspace passphrase. Everyone in it works from the same files.",
    color: "bg-sky-50 text-sky-600",
  },
  {
    icon: ShieldCheck,
    title: "Role-based access",
    text: "Admins and uploaders decide what gets deleted. Members can browse and download.",
    color: "bg-emerald-50 text-emerald-600",
  },
  {
    icon: Star,
    title: "Favorites",
    text: "Star the files you reach for most and find them again in one click.",
    color: "bg-amber-50 text-amber-600",
  },
  {
    icon: Trash2,
    title: "Trash and restore",
    text: "Deleted files go to the trash first, so a wrong click is never permanent.",
    color: "bg-rose-50 text-rose-600",
  },
];

const securitySteps = [
  {
    icon: KeyRound,
    title: "Your passphrase, your keys",
    text: "Each workspace has a passphrase that never leaves your device. Your browser turns it into the keys that lock and unlock your files.",
  },
  {
    icon: Lock,
    title: "Encrypted before upload",
    text: "Every file is sealed with AES-256-GCM on your device. If anyone tampers with the stored file, it simply won't open.",
  },
  {
    icon: Calculator,
    title: "Maths without decrypting",
    text: "Numbers in your CSVs are encrypted with the Paillier scheme, so the server can add them up while they stay encrypted. Only people with the workspace passphrase can read the result.",
  },
];

const steps = [
  { title: "Create your account", text: "Sign up in a few seconds with email or a social login, then invite your team if you like." },
  { title: "Set a workspace passphrase", text: "Choose a passphrase to generate your encryption keys. Share it only with people who should open your files." },
  { title: "Upload with confidence", text: "Every file is encrypted automatically before upload, then previewed and downloaded right in your browser." },
];

function PrimaryCta({ size = "lg" }: { size?: "lg" | "default" }) {
  return (
    <>
      <Show when="signed-in">
        <Button size={size} asChild className="gap-2 shadow-lg shadow-indigo-500/25">
          <Link href="/dashboard/files">
            Open your files
            <ArrowRight className="w-4 h-4" />
          </Link>
        </Button>
      </Show>
      <Show when="signed-out">
        <SignUpButton mode="modal" forceRedirectUrl="/dashboard/files">
          <Button size={size} className="gap-2 shadow-lg shadow-indigo-500/25">
            Get started for free
            <ArrowRight className="w-4 h-4" />
          </Button>
        </SignUpButton>
      </Show>
    </>
  );
}

// A static, decorative picture of the dashboard for the hero section.
function ProductPreview() {
  const files = [
    { name: "Brand guidelines", icon: FileText, color: "bg-rose-50 text-rose-500" },
    { name: "Team photo", icon: ImageIcon, color: "bg-violet-50 text-violet-500" },
    { name: "Q3 budget", icon: FileSpreadsheet, color: "bg-emerald-50 text-emerald-500" },
    { name: "Project proposal", icon: FileType2, color: "bg-sky-50 text-sky-500" },
    { name: "Product shots", icon: ImageIcon, color: "bg-violet-50 text-violet-500" },
    { name: "Contract draft", icon: FileText, color: "bg-rose-50 text-rose-500" },
  ];

  return (
    <div aria-hidden="true" className="relative mx-auto max-w-5xl">
      <div className="absolute -inset-4 rounded-3xl bg-gradient-to-r from-indigo-500/20 to-violet-500/20 blur-2xl" />
      <div className="relative rounded-2xl border bg-white shadow-2xl shadow-indigo-500/10 overflow-hidden">
        <div className="flex items-center gap-2 border-b bg-gray-50/80 px-4 py-3">
          <span className="h-3 w-3 rounded-full bg-gray-300" />
          <span className="h-3 w-3 rounded-full bg-gray-300" />
          <span className="h-3 w-3 rounded-full bg-gray-300" />
          <span className="ml-4 h-5 w-48 rounded-md bg-gray-200/70" />
          <span className="ml-auto flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
            <Lock className="h-3 w-3" /> End-to-end encrypted
          </span>
        </div>
        <div className="flex">
          <div className="hidden sm:flex w-44 flex-col gap-1 border-r p-4">
            <div className="rounded-md bg-indigo-600 px-3 py-2 text-xs font-medium text-white">All files</div>
            <div className="rounded-md px-3 py-2 text-xs text-gray-500">Favorites</div>
            <div className="rounded-md px-3 py-2 text-xs text-gray-500">Trash</div>
          </div>
          <div className="flex-1 p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="h-4 w-24 rounded bg-gray-800" />
              <div className="h-7 w-24 rounded-md bg-indigo-600" />
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {files.map(({ name, icon: Icon, color }) => (
                <div key={name} className="rounded-lg border p-3">
                  <div className={`mb-3 flex h-16 items-center justify-center rounded-md ${color}`}>
                    <Icon className="h-7 w-7" />
                  </div>
                  <div className="truncate text-xs font-medium text-gray-700">{name}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <main className="overflow-hidden">
      {/* Hero */}
      <section className="relative">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(99,102,241,0.14),transparent)]" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(to_right,#eef0f4_1px,transparent_1px),linear-gradient(to_bottom,#eef0f4_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />

        <div className="container mx-auto pt-20 pb-16 md:pt-28 text-center">
          <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border bg-white/70 px-4 py-1.5 text-sm text-muted-foreground shadow-sm">
            <Lock className="h-3.5 w-3.5 text-emerald-600" />
            End-to-end encrypted file storage
          </div>
          <h1 className="mx-auto max-w-4xl text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight text-gray-900">
            Your team&apos;s files,{" "}
            <span className="bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent">
              encrypted before they leave your device
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
            DandLY encrypts your files in your browser, so the server stores contents it can&apos;t read.
            With homomorphic encryption, it can still add up the numbers in your spreadsheets,
            without ever seeing them.
          </p>
          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3">
            <PrimaryCta />
            <Button size="lg" variant="outline" asChild>
              <a href="#how-it-works">See how it works</a>
            </Button>
          </div>
        </div>

        <div className="container mx-auto pb-24">
          <ProductPreview />
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-16 border-t bg-gray-50/60">
        <div className="container mx-auto py-24">
          <div className="mx-auto max-w-2xl text-center mb-16">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">Features</p>
            <h2 className="mt-3 text-3xl md:text-4xl font-bold tracking-tight">
              Everything you need to manage files
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
              Strong encryption without getting in the way of everyday work.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map(({ icon: Icon, title, text, color }) => (
              <div
                key={title}
                className="rounded-xl border bg-white p-6 transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-gray-200/70"
              >
                <div className={`mb-5 inline-flex h-11 w-11 items-center justify-center rounded-lg ${color}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-lg">{title}</h3>
                <p className="mt-2 text-muted-foreground leading-relaxed">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security */}
      <section id="security" className="scroll-mt-16 border-t bg-gray-950 text-white">
        <div className="container mx-auto grid gap-16 py-24 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-indigo-400">Security</p>
            <h2 className="mt-3 text-3xl md:text-4xl font-bold tracking-tight">
              Private by design, useful by default
            </h2>
            <p className="mt-4 text-lg text-gray-400">
              Most storage services can read your files. DandLY can&apos;t: the keys stay with you. And
              thanks to partially homomorphic encryption (PHE), the server can still do useful work
              on your encrypted data.
            </p>
            <div className="mt-10 space-y-8">
              {securitySteps.map(({ icon: Icon, title, text }) => (
                <div key={title} className="flex gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300 ring-1 ring-inset ring-indigo-400/20">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold">{title}</h3>
                    <p className="mt-1 text-gray-400 leading-relaxed">{text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* What the server sees: a decorative before/after of a CSV column total */}
          <div aria-hidden="true" className="rounded-2xl border border-white/10 bg-white/5 p-6 shadow-2xl">
            <div className="mb-5 flex items-center gap-2 text-sm font-medium text-gray-300">
              <EyeOff className="h-4 w-4 text-indigo-300" />
              What the server sees
            </div>
            <div className="space-y-2 font-mono text-xs">
              {["5f3a9c…e21b07", "a81d44…09fc3e", "1c7be0…77d4a2"].map((ciphertext, i) => (
                <div key={ciphertext} className="flex items-center justify-between gap-3 rounded-md bg-black/30 px-3 py-2">
                  <span className="text-gray-500">revenue[{i}]</span>
                  <span className="truncate text-gray-300">0x{ciphertext}</span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 rounded-md border border-indigo-400/30 bg-indigo-500/10 px-3 py-2">
                <span className="text-indigo-300">sum (computed encrypted)</span>
                <span className="truncate text-indigo-200">0x9be41f…c03d58</span>
              </div>
            </div>
            <div className="my-5 flex items-center gap-3 text-xs text-gray-500">
              <div className="h-px flex-1 bg-white/10" />
              decrypted only in your browser
              <div className="h-px flex-1 bg-white/10" />
            </div>
            <div className="flex items-center justify-between rounded-lg bg-white px-4 py-3 text-gray-900">
              <span className="text-sm font-medium">Revenue total</span>
              <span className="text-lg font-bold tabular-nums">1,000.24</span>
            </div>
            <p className="mt-5 text-xs leading-relaxed text-gray-500">
              AES-256-GCM for files · 2048-bit Paillier for numbers · PBKDF2 key derivation. File
              names and types stay visible so you can search and sort.
            </p>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-16 border-t">
        <div className="container mx-auto py-24">
          <div className="mx-auto max-w-2xl text-center mb-16">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">How it works</p>
            <h2 className="mt-3 text-3xl md:text-4xl font-bold tracking-tight">Up and running in minutes</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-8">
            {steps.map(({ title, text }, i) => (
              <div key={title} className="relative text-center md:text-left">
                <div className="mx-auto md:mx-0 mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground shadow-lg shadow-indigo-500/25">
                  {i + 1}
                </div>
                <h3 className="font-semibold text-lg">{title}</h3>
                <p className="mt-2 text-muted-foreground leading-relaxed">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Call to action */}
      <section className="container mx-auto pb-24">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-600 px-8 py-16 text-center shadow-xl shadow-indigo-500/20">
          <div className="absolute inset-0 bg-[radial-gradient(40%_60%_at_80%_0%,rgba(255,255,255,0.18),transparent)]" />
          <h2 className="relative text-3xl md:text-4xl font-bold tracking-tight text-white">
            Ready to get organized?
          </h2>
          <p className="relative mx-auto mt-4 max-w-xl text-lg text-indigo-100">
            Create your free account, set a passphrase, and upload your first encrypted file in under a minute.
          </p>
          <div className="relative mt-8 flex justify-center">
            <Show when="signed-in">
              <Button size="lg" variant="secondary" asChild className="gap-2">
                <Link href="/dashboard/files">
                  Open your files
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </Button>
            </Show>
            <Show when="signed-out">
              <SignUpButton mode="modal" forceRedirectUrl="/dashboard/files">
                <Button size="lg" variant="secondary" className="gap-2">
                  Get started for free
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </SignUpButton>
            </Show>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t bg-gray-50/60">
        <div className="container mx-auto flex flex-col md:flex-row items-center justify-between gap-6 py-10">
          <div className="flex flex-col items-center md:items-start gap-2">
            <Logo />
            <p className="text-sm text-muted-foreground">End-to-end encrypted file storage for teams.</p>
          </div>
          <nav className="flex items-center gap-6 text-sm text-muted-foreground">
            <a href="#features" className="hover:text-foreground transition-colors">Features</a>
            <a href="#security" className="hover:text-foreground transition-colors">Security</a>
            <a href="#how-it-works" className="hover:text-foreground transition-colors">How it works</a>
            <Show when="signed-in">
              <Link href="/dashboard/files" className="hover:text-foreground transition-colors">Dashboard</Link>
            </Show>
            <Show when="signed-out">
              <SignInButton mode="modal" forceRedirectUrl="/dashboard/files">
                <button className="hover:text-foreground transition-colors">Sign in</button>
              </SignInButton>
            </Show>
          </nav>
          <p className="text-sm text-muted-foreground">
            © {new Date().getFullYear()} DandLY · Created by EbenCode
          </p>
        </div>
      </footer>
    </main>
  );
}
