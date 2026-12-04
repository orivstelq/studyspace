import Image from "next/image";
import Link from "next/link";

export default function HomePage() {
  return (
    <main id="main-content" className="app-gutters flex w-full flex-1">
      <section className="grid w-full items-center gap-6 py-14 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] md:py-16 lg:gap-8">
        <div className="md:pl-[clamp(0rem,3.2vw,4rem)]">
          <h1 className="max-w-[11ch] text-balance text-[clamp(3.25rem,7vw,8rem)] leading-[.98] font-semibold tracking-[-0.065em]">
            Find a place to focus.
          </h1>
          <p className="mt-6 max-w-[43ch] text-base leading-relaxed text-muted lg:text-lg">
            Find libraries, cafés, and coworking spaces across US cities or near your current location.
          </p>
          <Link
            href="/explore"
            className="mt-6 inline-flex min-h-11 items-center justify-center rounded-md bg-harbor px-5 text-sm font-semibold text-white transition-colors hover:bg-ink active:bg-ink"
          >
            Explore study spaces
          </Link>
        </div>
        <div aria-hidden="true" className="hidden min-h-[min(54dvh,35rem)] place-items-center border-l border-clay md:grid">
          <Image src="/brand/symbol.svg" width={244} height={176} alt="" unoptimized
            className="h-auto w-[clamp(11rem,22vw,23rem)] max-w-[78%]" />
        </div>
      </section>
    </main>
  );
}
