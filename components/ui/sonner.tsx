import * as React from "react"
import { useTheme } from "@/src/context/ThemeContext"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CheckCircle2, Info, AlertTriangle, XCircle, Loader2 } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group z-[999999]"
      richColors
      closeButton
      expand
      gap={10}
      duration={3200}
      visibleToasts={2}
      icons={{
        success: (
          <CheckCircle2 className="size-4 stroke-[2.5] text-white shrink-0" />
        ),
        info: (
          <Info className="size-4 stroke-[2.5] text-white shrink-0" />
        ),
        warning: (
          <AlertTriangle className="size-4 stroke-[2.5] text-slate-950 shrink-0" />
        ),
        error: (
          <XCircle className="size-4 stroke-[2.5] text-white shrink-0" />
        ),
        loading: (
          <Loader2 className="size-4 stroke-[2.5] animate-spin text-white shrink-0" />
        ),
      }}
      toastOptions={{
        classNames: {
          toast: "group toast px-3.5 py-2.5 sm:px-4 sm:py-3 pr-9 rounded-xl shadow-xl border-2 border-slate-900/90 dark:border-white/90 bg-slate-900 text-white dark:bg-slate-950 font-bold text-xs sm:text-sm tracking-tight flex items-center gap-2.5 min-w-[240px] max-w-[92vw] transition-all",
          title: "font-black text-xs sm:text-sm text-white leading-snug",
          description: "font-semibold text-[11px] sm:text-xs mt-0.5 leading-snug text-slate-200",
          success: "!bg-emerald-600 !text-white !border-white/90 dark:!border-emerald-300 !shadow-xl [&_[data-title]]:!text-white [&_[data-description]]:!text-emerald-50",
          error: "!bg-red-600 !text-white !border-white/90 dark:!border-red-300 !shadow-xl [&_[data-title]]:!text-white [&_[data-description]]:!text-red-50",
          warning: "!bg-amber-500 !text-slate-950 !border-slate-950/80 dark:!border-white !shadow-xl [&_[data-title]]:!text-slate-950 [&_[data-description]]:!text-slate-900",
          info: "!bg-blue-600 !text-white !border-white/90 dark:!border-blue-300 !shadow-xl [&_[data-title]]:!text-white [&_[data-description]]:!text-blue-50",
          closeButton: "!bg-white/25 hover:!bg-white/45 !text-current !border-current/30 !rounded-full !w-6 !h-6 !flex !items-center !justify-center !top-2 !right-2 !left-auto !transform-none",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }

