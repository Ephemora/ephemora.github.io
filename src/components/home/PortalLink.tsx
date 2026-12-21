"use client";

/* Public name used by the home and product pages. The shared WorldLink owns
   the arbitration: product-world entries use the ring portal, while every
   other internal link falls through to the warm route sheet in template. */

import type Link from "next/link";
import type { ComponentProps, MouseEventHandler } from "react";
import { WorldLink } from "@/components/WorldTransition";

type PortalLinkProps = Omit<ComponentProps<typeof Link>, "href" | "onClick"> & {
  href: string;
  world: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
};

export default function PortalLink(props: PortalLinkProps) {
  return <WorldLink {...props} />;
}
