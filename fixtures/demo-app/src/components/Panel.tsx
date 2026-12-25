import React from "react";

export interface PanelProps {
  title: string;
  subtitle?: string;
  padding?: "sm" | "md" | "lg";
  elevated?: boolean;
  children: React.ReactNode;
}

export function Panel({
  title,
  subtitle,
  padding = "md",
  elevated = false,
  children,
}: PanelProps) {
  return (
    <section
      className={`rounded-card border border-border p-${padding} ${elevated ? "bg-elevated" : "bg-surface"}`}
    >
      <header>
        <h2 className="text-ink font-sans">{title}</h2>
        {subtitle && <p className="text-muted">{subtitle}</p>}
      </header>
      <div>{children}</div>
    </section>
  );
}
