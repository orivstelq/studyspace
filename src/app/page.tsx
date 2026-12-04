import Link from "next/link";

export default function HomePage() {
  return (
    <main id="main-content" className="mx-auto flex w-full max-w-6xl flex-1 items-center px-4 sm:px-8">
      <section className="max-w-2xl py-14 sm:py-20 lg:py-24">
        <h1 className="max-w-[15ch] text-[clamp(2.5rem,7vw,4.75rem)] leading-[1.04] font-semibold tracking-[-0.045em]">
          Find a place to focus.
        </h1>
        <p className="mt-5 max-w-md text-base leading-7 text-muted sm:text-lg">
          Find libraries, cafés, and coworking spaces across US cities or near your current location.
        </p>
        <Link href="/explore"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-md bg-harbor px-4 text-sm font-semibold text-white transition-colors hover:bg-ink active:bg-ink">
          Explore study spaces
        </Link>
      </section>
    </main>
  );
}
