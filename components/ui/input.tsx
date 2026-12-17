import * as React from "react"
import { cn } from "@/lib/utils"

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, value, onChange, onFocus, onBlur, ...props }, ref) => {
    const isNumberControlled = type === "number" && value !== undefined
    const [draftValue, setDraftValue] = React.useState<string | null>(null)
    const isFocusedRef = React.useRef(false)

    React.useEffect(() => {
      if (!isNumberControlled && draftValue !== null) {
        setDraftValue(null)
      }
    }, [isNumberControlled, draftValue])

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      if (isNumberControlled) {
        isFocusedRef.current = true
        setDraftValue(value === null ? "" : String(value))
      }
      onFocus?.(e)
    }

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (isNumberControlled) {
        let nextRaw = e.target.value
        if (
          draftValue === "0" &&
          /^-?0+[1-9]/.test(nextRaw) &&
          !nextRaw.includes(".")
        ) {
          nextRaw = nextRaw.replace(/^(-?)0+([1-9])/, "$1$2")
          e.target.value = nextRaw
          e.currentTarget.value = nextRaw
        }
        setDraftValue(nextRaw)
      }
      onChange?.(e)
    }

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      if (isNumberControlled) {
        isFocusedRef.current = false
        setDraftValue(null)
      }
      onBlur?.(e)
    }

    const resolvedValue =
      isNumberControlled && isFocusedRef.current && draftValue !== null
        ? draftValue
        : value

    return (
      <input
        type={type}
        className={cn(
          "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...(value !== undefined ? { value: resolvedValue } : {})}
        onFocus={handleFocus}
        onChange={handleChange}
        onBlur={handleBlur}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
