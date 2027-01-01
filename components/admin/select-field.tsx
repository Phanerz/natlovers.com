"use client";

import {Children, Fragment, isValidElement, type ReactNode} from "react";
import {Dropdown, type Item} from "@/components/stockist/glass";

// Takes <option> children like a built-in dropdown, and draws the site's own one. An option without a value
// is the text shown while nothing is chosen.
function text(node: ReactNode): string {
  return Children.toArray(node)
    .map((part) => (isValidElement<{children?: ReactNode}>(part) ? text(part.props.children) : String(part)))
    .join("");
}

function items(node: ReactNode): Item[] {
  return Children.toArray(node).flatMap((part) => {
    if (!isValidElement<{value?: string | number; children?: ReactNode}>(part)) return [];
    if (part.type === Fragment) return items(part.props.children);
    return [{value: String(part.props.value ?? ""), label: text(part.props.children)}];
  });
}

export function SelectField({value, onChange, children, disabled, label, look = "field"}: {value: string; onChange: (value: string) => void; children: ReactNode; disabled?: boolean; label?: string; look?: "glass" | "field"}) {
  return <Dropdown label={label} options={items(children)} value={value} onChange={onChange} disabled={disabled} look={look} />;
}
