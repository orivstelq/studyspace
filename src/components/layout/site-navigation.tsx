"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navigation = [
    { label: "Home", href: "/" },
    { label: "Explore", href: "/explore" },
    { label: "Saved", href: "/saved" },
] as const;

export function SiteNavigation() {
    const pathname = usePathname();
    return navigation.map(({ label, href }) => (
        <li key={href}>
            <Link href={href} aria-current={pathname === href ? "page" : undefined}
                className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium transition-colors hover:bg-linen aria-[current=page]:font-semibold aria-[current=page]:text-harbor aria-[current=page]:underline aria-[current=page]:underline-offset-4 sm:px-3">
                {label}
            </Link>
        </li>
    ));
}
