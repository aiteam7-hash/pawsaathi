import { ArrowLeft, Bot, Eye, FileCheck2, Gavel, Languages, Lock, Scale, ShieldCheck, UserCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "../ui";

export const metadata: Metadata = { title: "Responsible AI · PawSaathi", description: "How PawSaathi uses AI safely: it suggests, people decide." };

const RULES = [
  { icon: UserCheck, title: "The AI suggests; people decide", body: "AI reads photos and words and proposes actions. Urgency is set by fixed rules from what it saw, and every high-risk action (linking reports, suspending a team, a legal complaint) needs a person to approve it." },
  { icon: Bot, title: "Agents have a short leash", body: "The dispatcher agent may only do one thing on its own: send a rescue request to the next-best team, which that team still has to accept. Everything else waits in the admin's queue, with its reasons." },
  { icon: ShieldCheck, title: "No AI medical advice", body: "The AI never diagnoses or suggests treatment. Safety tips shown to the public are fixed text written by people. Every AI reading is labelled as a suggestion." },
  { icon: Eye, title: "Every decision is explained and logged", body: "Matches show their reasons (distance, capability, score). Photo findings are drawn on the photo. Every admin and agent action is in the activity log, including each time an access code is revealed." },
  { icon: Scale, title: "We measure accuracy in public", body: "Our AI scoreboard tests the AI on reports in nine Indian languages, including attempts to trick it, and compares it with plain keyword rules." },
  { icon: Languages, title: "Built for India's languages", body: "Speech and translation use Sarvam AI's Indian-language models, so people can report in Hindi, Kannada, Tamil, Bengali and more, and hear updates in their own language." },
  { icon: Lock, title: "Privacy by default", body: "Reporting needs no account. Contact details are shown only to the responding team. Organisation access codes are hashed and sealed; only the master admin password can reveal one." },
  { icon: FileCheck2, title: "Reports can't be lost to an AI failure", body: "The original report is saved before any AI runs and is never edited. If Claude fails, Gemini takes over; if both fail, the case goes to manual review." },
  { icon: Gavel, title: "Accountability for rescuers", body: "Rescue scores come from case history, not opinions. Low scores are flagged, and complaints are drafted only from platform records for a person to review before anything is filed." },
];

export default function ResponsibleAI() {
  return (
    <div className="flex-1">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4"><Link href="/"><Brand /></Link><Link href="/evals" className="text-sm font-medium text-teal-700 hover:underline">AI scoreboard</Link></header>
      <main className="mx-auto max-w-5xl px-5 pb-20">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Home</Link>
        <h1 className="mt-6 max-w-2xl text-4xl font-semibold tracking-tight text-slate-900">Responsible AI, built in from the first line.</h1>
        <p className="mt-3 max-w-2xl text-slate-600">Animal rescue is urgent and real. Here is exactly what our AI may and may not do.</p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {RULES.map((r) => (
            <section key={r.title} className="rounded-2xl border border-slate-200 bg-white p-5">
              <r.icon className="h-6 w-6 text-teal-700" />
              <h2 className="mt-3 font-semibold text-slate-900">{r.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{r.body}</p>
            </section>
          ))}
        </div>
        <section className="mt-10 rounded-2xl bg-[#0b1220] p-6 text-slate-300">
          <h2 className="font-semibold text-white">Models we use</h2>
          <ul className="mt-3 space-y-1.5 text-sm">
            <li><b className="text-white">Claude (Anthropic):</b> main AI for photo and text reading, the dispatcher agent, verification, PawPrint ID, drafting.</li>
            <li><b className="text-white">Gemini (Google):</b> automatic backup when Claude is unavailable.</li>
            <li><b className="text-white">Sarvam AI:</b> speech-to-text, text-to-speech and translation in Indian languages.</li>
          </ul>
        </section>
      </main>
    </div>
  );
}
