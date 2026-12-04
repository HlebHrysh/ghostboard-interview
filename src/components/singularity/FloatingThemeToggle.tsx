"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { isCopilotPerformanceRoute } from "@/components/ui/GhostFx";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

/** Always-reachable theme switch (pages without a navbar: auth, cabinet, HUD). */
export function FloatingThemeToggle() {
  const pathname = usePathname();
  const skipRoute = isCopilotPerformanceRoute(pathname);
  const [hasNavbar, setHasNavbar] = useState(true);

  useEffect(() => {
    if (skipRoute) return;
    const sync = () => setHasNavbar(Boolean(document.querySelector("nav")));
    sync();
    const raf = window.requestAnimationFrame(sync);
    return () => window.cancelAnimationFrame(raf);
  }, [pathname, skipRoute]);

  if (skipRoute || hasNavbar) return null;

  return (
    <div className="gb-apple-dock sg-float-theme rounded-full p-1 border border-[rgba(176,199,217,0.18)] shadow-[0_8px_28px_rgba(0,0,0,0.65)]">
      <ThemeToggle />
    </div>
  );
}
