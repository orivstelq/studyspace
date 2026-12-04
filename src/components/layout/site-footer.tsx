import Link from "next/link";

export function SiteFooter() {
    return (
        <footer className="app-footer mt-auto border-t border-clay bg-paper">
            <div className="app-gutters flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 text-sm">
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
