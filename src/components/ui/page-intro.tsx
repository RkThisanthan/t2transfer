import type { ReactNode } from "react";

// Figma "Page introduction" (5:3915): title, optional description and actions.
export function PageIntro({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-6">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h1 className="text-[24px] font-bold text-ink lg:text-[28px]">{title}</h1>
        {description ? <p className="text-[13px] leading-[1.5] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
