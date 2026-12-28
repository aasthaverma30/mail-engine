"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const LINKS = [
  { href: "/campaigns", label: "Campaigns" },
  { href: "/leads", label: "Leads" },
  { href: "/reports", label: "Reports" },
  { href: "/mailboxes", label: "Mailboxes" },
  { href: "/warmup", label: "Warmup" },
  { href: "/deliverability", label: "Deliverability" },
  { href: "/unibox", label: "Unibox" },
];

export function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  if (pathname === "/login") return null;

  return (
    <nav className="w-56 shrink-0 border-r border-zinc-800 bg-zinc-900 p-4 flex flex-col gap-1">
      <div className="px-2 py-3 font-semibold text-zinc-100">Mail Engine</div>
      {LINKS.map((link) => {
        const active = pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`rounded px-3 py-2 text-sm ${
              active ? "bg-zinc-800 text-white" : "text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
      <form action="/api/auth/logout" method="post" className="mt-auto">
        <button
          formAction="/api/auth/logout"
          className="w-full rounded px-3 py-2 text-left text-sm text-zinc-500 hover:bg-zinc-800/60 hover:text-zinc-300"
          onClick={async (e) => {
            e.preventDefault();
            await fetch("/api/auth/logout", { method: "POST" });
            router.push("/login");
            router.refresh();
          }}
        >
          Log out
        </button>
      </form>
    </nav>
  );
}
