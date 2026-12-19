"use client";

import type {ReactNode} from "react";
import {usePathname} from "next/navigation";

// The site footer closes the home page only. Every other page (catalogue, product pages,
// account, admin, legal pages) ends with its own content; the menu reaches everything else.
export function FooterGate({children}: {children: ReactNode}) {
  const pathname = usePathname();
  if (pathname !== "/") return null;
  return <>{children}</>;
}
