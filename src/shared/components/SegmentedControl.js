"use client";

import { cn } from "@/shared/utils/cn";

export default function SegmentedControl({
  options = [],
  value,
  onChange,
  size = "md",
  ariaLabel = "View",
  className,
}) {
  const sizes = {
    sm: "h-7 text-xs",
    md: "h-9 text-sm",
    lg: "h-11 text-base",
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "lg-inset inline-flex min-w-0 max-w-full items-center overflow-x-auto rounded-full p-1",
        className
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={cn(
            "lg-btn shrink-0 whitespace-nowrap rounded-full px-3 font-medium transition-colors sm:px-4",
            sizes[size],
            value === option.value
              ? "lg-segment-active bg-white/90 text-primary dark:bg-primary/15"
              : "text-text-muted hover:text-text-main"
          )}
        >
          {option.icon && (
            <span aria-hidden="true" className="material-symbols-outlined text-[16px] mr-1.5">
              {option.icon}
            </span>
          )}
          {option.label}
        </button>
      ))}
    </div>
  );
}
