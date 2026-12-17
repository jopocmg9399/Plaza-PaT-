import React, { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface ResponsiveLayoutWrapperProps {
  /** The navigation bar content rendered inside the sticky top bar (enforced z-50) */
  header?: ReactNode;
  /** Main scrollable page content rendered underneath the sticky navigation bar */
  children: ReactNode;
  /** Optional bottom floating action dock or bar */
  bottomDock?: ReactNode;
  /** Optional sub-header banner (e.g. data saver, offline indicator, referral notice) */
  subHeaderBanner?: ReactNode;
  /** Optional footer content rendered at the end of the scrollable content area */
  footer?: ReactNode;
  /** Additional classes for the outer wrapper */
  className?: string;
  /** Additional classes for the header container */
  headerClassName?: string;
  /** Additional classes for the main content area */
  contentClassName?: string;
  /** Whether header should have default padding and constraints */
  containedHeader?: boolean;
}

/**
 * Global Responsive Layout Wrapper
 * 
 * Enforces:
 * 1. A sticky top navigation bar with z-index: 50 that remains permanently accessible.
 * 2. A scrollable content area underneath with safe viewport bounds.
 * 3. Strict viewport boundaries and non-overlap guarantees for absolute / fixed
 *    positioned components like the AI assistant and floating docks.
 */
export default function ResponsiveLayoutWrapper({
  header,
  children,
  bottomDock,
  subHeaderBanner,
  footer,
  className,
  headerClassName,
  contentClassName,
  containedHeader = false
}: ResponsiveLayoutWrapperProps) {
  return (
    <div 
      className={cn(
        "min-h-screen w-full max-w-full flex flex-col bg-background text-foreground relative overflow-x-clip antialiased selection:bg-amber-500/20",
        "[--header-height-mobile:4rem] [--header-height-desktop:5rem]",
        className
      )}
      data-testid="responsive-layout-wrapper"
    >
      {/* 1. ENFORCED STICKY TOP NAVIGATION BAR (z-index: 50) */}
      {header && (
        <header 
          id="app-sticky-header"
          className={cn(
            "sticky top-0 z-50 w-full max-w-full border-b border-border/80 bg-background/90 dark:bg-slate-950/90 backdrop-blur-xl shadow-xs transition-colors shrink-0",
            headerClassName
          )}
        >
          {containedHeader ? (
            <div className="w-full max-w-7xl mx-auto flex h-16 sm:h-20 items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6">
              {header}
            </div>
          ) : (
            header
          )}
        </header>
      )}

      {/* 2. SUB-HEADER BANNER (If present, e.g. Data Saver or Offline notification) */}
      {subHeaderBanner && (
        <div id="app-subheader-banner" className="relative z-40 w-full shrink-0">
          {subHeaderBanner}
        </div>
      )}

      {/* 3. SCROLLABLE CONTENT AREA UNDERNEATH */}
      <main 
        id="app-main-content"
        className={cn(
          "flex-1 w-full max-w-full relative min-h-0",
          bottomDock ? "pb-28 sm:pb-36" : "pb-12 sm:pb-16",
          contentClassName
        )}
      >
        {children}
      </main>

      {/* 4. OPTIONAL FOOTER */}
      {footer && (
        <div id="app-footer" className="w-full shrink-0">
          {footer}
        </div>
      )}

      {/* 5. OPTIONAL BOTTOM FLOATING DOCK (z-index: 40) */}
      {bottomDock && (
        <div 
          id="app-bottom-dock" 
          className="fixed bottom-3 sm:bottom-5 inset-x-0 z-40 pointer-events-none px-3 sm:px-6 pb-[env(safe-area-inset-bottom,0px)]"
        >
          {bottomDock}
        </div>
      )}
    </div>
  );
}
