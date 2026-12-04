import type { ReactNode } from "react";

export function PolicyPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
    return (
        <main id="main-content" className="mx-auto w-full max-w-[44rem] px-4 py-8 sm:px-8 sm:py-12">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
            <p className="mt-3 text-base leading-7 text-muted">{intro}</p>
            <div className="policy-content mt-6">{children}</div>
        </main>
    );
}

export function PolicySection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
    return (
        <section id={id} aria-labelledby={`${id}-heading`} className="border-t border-clay py-5">
            <h2 id={`${id}-heading`} className="text-lg font-semibold tracking-tight">{title}</h2>
            <div className="mt-2 space-y-3 text-[15px] leading-7 text-muted">{children}</div>
        </section>
    );
}
