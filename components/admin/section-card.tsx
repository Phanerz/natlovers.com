import type {ReactNode} from "react";

export function SectionCard({
  title,
  description,
  action,
  children
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="card space-y-6 p-6 sm:p-8">
      <div className="flex items-start justify-between gap-3 border-b border-[#eadfc9] pb-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl text-forest-900">{title}</h2>
          {description ? <p className="text-xs text-forest-500">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}
