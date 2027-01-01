import type {ReactNode} from "react";

// One part of a form: its name and a short explanation on the left, its fields on the right, a fine line
// above it. On smaller screens the name sits on top. The layout is .admin-section in app/admin.css.
export function SectionCard({title, description, action, children}: {title: string; description?: string; action?: ReactNode; children: ReactNode}) {
  return (
    <section className="admin-section">
      <div className="space-y-2">
        <h2 className="font-display text-forest-900">{title}</h2>
        {description ? <p className="max-w-prose text-sm text-forest-600">{description}</p> : null}
        {action ? <div className="pt-1">{action}</div> : null}
      </div>
      <div className="admin-section-body space-y-6">{children}</div>
    </section>
  );
}
