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
      duration={4500}
      visibleToasts={5}
      icons={{
        success: (
          <CheckCircle2 className="size-5 stroke-[2.5] text-white shrink-0" />
        ),
        info: (
          <Info className="size-5 stroke-[2.5] text-white shrink-0" />
        ),
        warning: (
          <AlertTriangle className="size-5 stroke-[2.5] text-slate-950 shrink-0" />
        ),
        error: (
          <XCircle className="size-5 stroke-[2.5] text-white shrink-0" />
        ),
        loading: (
          <Loader2 className="size-5 stroke-[2.5] animate-spin text-white shrink-0" />
        ),
      }}
      toastOptions={{
        classNames: {
          toast: "group toast p-4 sm:p-5 rounded-2xl shadow-2xl border-3 border-slate-900 dark:border-white bg-slate-900 text-white dark:bg-slate-950 font-bold text-sm tracking-tight flex items-center gap-3 min-w-[320px] max-w-[92vw] transition-all ring-4 ring-black/10",
          title: "font-black text-sm text-white",
          description: "font-bold text-xs mt-0.5 leading-relaxed text-slate-200",
          success: "!bg-emerald-600 !text-white !border-white dark:!border-emerald-300 !shadow-2xl !ring-4 !ring-emerald-600/30 [&_[data-title]]:!text-white [&_[data-description]]:!text-emerald-50",
          error: "!bg-red-600 !text-white !border-white dark:!border-red-300 !shadow-2xl !ring-4 !ring-red-600/30 [&_[data-title]]:!text-white [&_[data-description]]:!text-red-50",
          warning: "!bg-amber-500 !text-slate-950 !border-slate-950 dark:!border-white !shadow-2xl !ring-4 !ring-amber-500/30 [&_[data-title]]:!text-slate-950 [&_[data-description]]:!text-slate-900",
          info: "!bg-blue-600 !text-white !border-white dark:!border-blue-300 !shadow-2xl !ring-4 !ring-blue-600/30 [&_[data-title]]:!text-white [&_[data-description]]:!text-blue-50",
          closeButton: "!bg-white/30 hover:!bg-white/50 !text-white !border-white/50 !rounded-full !w-7 !h-7 !flex !items-center !justify-center !top-3 !right-3",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }

