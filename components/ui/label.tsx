import * as React from "react";
import { cn } from "@/lib/utilities/format";

export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
}

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, children, required, ...props }, ref) => (
    <label
      ref={ref}
      className={cn(
        "block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1",
        className
      )}
      {...props}
    >
      {children}
      {required && <span className="ml-0.5 text-red-600">*</span>}
    </label>
  )
);
Label.displayName = "Label";
