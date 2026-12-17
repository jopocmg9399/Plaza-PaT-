import * as React from "react"
import { cn } from "@/lib/utils"

export interface SliderProps {
  value?: [number, number] | number[];
  defaultValue?: [number, number] | number[];
  min?: number;
  max?: number;
  step?: number;
  onValueChange?: (value: [number, number]) => void;
  className?: string;
  disabled?: boolean;
}

export function Slider({
  value,
  defaultValue = [0, 100],
  min = 0,
  max = 100,
  step = 1,
  onValueChange,
  className,
  disabled = false,
}: SliderProps) {
  const currentVal = value || defaultValue;
  const minVal = currentVal[0] ?? min;
  const maxVal = currentVal[1] ?? max;

  const handleMinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextMin = Math.min(Number(e.target.value), maxVal);
    onValueChange?.([nextMin, maxVal]);
  };

  const handleMaxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextMax = Math.max(Number(e.target.value), minVal);
    onValueChange?.([minVal, nextMax]);
  };

  const minPercent = Math.max(0, Math.min(100, ((minVal - min) / (max - min)) * 100));
  const maxPercent = Math.max(0, Math.min(100, ((maxVal - min) / (max - min)) * 100));

  return (
    <div className={cn("relative flex w-full touch-none select-none items-center py-2", className)}>
      <div className="relative h-2 w-full grow overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className="absolute h-full bg-primary rounded-full"
          style={{
            left: `${minPercent}%`,
            width: `${Math.max(0, maxPercent - minPercent)}%`,
          }}
        />
      </div>

      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={minVal}
        disabled={disabled}
        onChange={handleMinChange}
        className="absolute w-full h-2 appearance-none bg-transparent pointer-events-auto cursor-pointer accent-primary opacity-0 z-20"
      />

      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={maxVal}
        disabled={disabled}
        onChange={handleMaxChange}
        className="absolute w-full h-2 appearance-none bg-transparent pointer-events-auto cursor-pointer accent-primary opacity-0 z-30"
      />

      {/* Visual thumbs */}
      <div
        className="absolute h-5 w-5 rounded-full border-2 border-primary bg-background shadow-md transition-colors pointer-events-none z-10 -translate-x-1/2"
        style={{ left: `${minPercent}%` }}
      />
      <div
        className="absolute h-5 w-5 rounded-full border-2 border-primary bg-background shadow-md transition-colors pointer-events-none z-10 -translate-x-1/2"
        style={{ left: `${maxPercent}%` }}
      />
    </div>
  );
}
