import Link from "next/link";

export function SiteFooter() {
    return (
        <footer className="mt-auto border-t border-clay bg-paper">
            <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 text-sm sm:px-8">
                <p className="font-medium">StudySpace</p>
                <nav aria-label="Legal">
                    <ul className="flex gap-2">
                        <li><Link href="/privacy" className="inline-flex min-h-11 items-center px-2 text-muted underline-offset-4 hover:underline">Privacy</Link></li>
                        <li><Link href="/terms" className="inline-flex min-h-11 items-center px-2 text-muted underline-offset-4 hover:underline">Terms</Link></li>
                    </ul>
                </nav>
            </div>
        </footer>
    );
}
