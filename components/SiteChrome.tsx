"use client";

import React, { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Navbar from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import CartDrawer from "@/components/CartDrawer";
import CartInitializer from "@/components/CartInitializer";
import WishlistInitializer from "@/components/WishlistInitializer";
import NavigationLoader from "@/components/NavigationLoader";

function SiteFooterGate() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isGateway =
    pathname === "/" &&
    !searchParams.get("gender") &&
    !searchParams.get("explore");

  if (isGateway) {
    return null;
  }

  return <Footer />;
}

export function SiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdminRoute = pathname?.startsWith("/admin");

  if (isAdminRoute) {
    return <>{children}</>;
  }

  return (
    <>
      <Suspense fallback={<div className="h-[72px] bg-white hidden md:block" />}>
        <Navbar />
      </Suspense>
      <CartDrawer />
      {children}
      <Suspense fallback={null}>
        <SiteFooterGate />
      </Suspense>
      <CartInitializer />
      <WishlistInitializer />
      <Suspense fallback={null}>
        <NavigationLoader />
      </Suspense>
    </>
  );
}
