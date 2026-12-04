"use client";

import { useEffect } from "react";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("Anizoni application error:", error); }, [error]);
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080611] px-5 py-12 text-white">
      <section className="w-full max-w-md rounded-3xl border border-violet-400/20 bg-[#12101e] p-8 text-center shadow-[0_0_70px_rgba(124,58,237,.14)]">
        <img src="/anizoni-logo.webp" alt="Anizoni" className="mx-auto mb-6 h-28 w-28 rounded-2xl bg-white object-contain p-2" />
        <h1 className="text-2xl font-black">The Anizoni World hit a snag.</h1>
        <p className="mt-3 text-sm leading-6 text-slate-400">Something went wrong while opening this page. Try again to continue.</p>
        <button type="button" onClick={() => reset()} className="mt-6 rounded-xl bg-violet-600 px-6 py-3 text-sm font-bold text-white transition hover:bg-violet-500">Try again</button>
      </section>
    </main>
  );
}
