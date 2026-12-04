import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { AccountMenu } from "./account-menu";
import { SiteNavigation } from "./site-navigation";

export function SiteHeader() {
    return (
        <header className="app-header border-b border-clay bg-white">
            <div className="app-gutters flex min-h-[calc(var(--toolbar-height)-1px)] w-full flex-wrap items-center justify-between gap-x-3 py-1">
                <Link href="/" className="inline-flex min-h-11 shrink-0 items-center gap-2.5 text-lg font-semibold tracking-tight"
                    aria-label="StudySpace home">
                    <Image src="/brand/symbol.svg" alt="" width={18} height={24} unoptimized className="h-6 w-auto" />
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
