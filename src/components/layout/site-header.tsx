import Link from "next/link";
import { Suspense } from "react";
import { AccountMenu } from "./account-menu";
import { SiteNavigation } from "./site-navigation";

export function SiteHeader() {
    return (
        <header className="border-b border-clay bg-paper">
            <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-3 px-4 py-1 sm:px-8">
                <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-lg font-semibold tracking-tight"
                    aria-label="StudySpace home">
                    <span aria-hidden="true" className="grid size-7 place-items-center rounded-md bg-harbor text-sm text-white">S.</span>
                    StudySpace
                </Link>
                <nav aria-label="Main navigation" className="ml-auto max-[27rem]:ml-0 max-[27rem]:w-full">
                    <ul className="flex flex-wrap items-center gap-0.5 max-[27rem]:justify-between sm:gap-2">
                        <Suspense><SiteNavigation /></Suspense>
                        <li>
                            <Suspense fallback={<span className="inline-flex min-h-11 items-center px-2 text-sm text-muted">Account</span>}>
                                <AccountMenu />
                            </Suspense>
                        </li>
                    </ul>
                </nav>
            </div>
        </header>
    );
}
