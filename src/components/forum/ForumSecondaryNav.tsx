"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function ForumSecondaryNav({ forumId }: { forumId: string }) {
  const pathname = (usePathname() ?? "").replace(/\/$/, "");
  const base = `/forum/${forumId}`;
  const items = [
    { label: "토론", href: `${base}/`, match: (p: string) => p === base },
    { label: "논의 지도", href: `${base}/map/`, match: (p: string) => p.startsWith(`${base}/map`) },
    { label: "글별 근거", href: `${base}/posts/`, match: (p: string) => p.startsWith(`${base}/posts`) },
  ];
  return (
    <nav className="secondary-nav" aria-label="토론 메뉴">
      <ul>
        {items.map((it) => (
          <li key={it.href}>
            <Link href={it.href} aria-current={it.match(pathname) ? "page" : undefined}>{it.label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
