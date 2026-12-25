import React from "react";
import { Button } from "../components/Button";
import { Panel } from "../components/Panel";

export function BillingPage() {
  return (
    <main className="bg-canvas text-ink p-[17px]">
      {/* Intentional drift: raw hex values close to locked tokens, arbitrary Tailwind spacing/radius, fabricated var, wrong prop */}
      <Panel title="Invoices" subtitle="Monthly settlement history" cardStyle="flat">
        <div
          style={{
            backgroundColor: "#171a1e",
            color: "#f0f3f7",
            borderColor: "var(--brand-glow)",
          }}
          className="rounded-[9px] text-[#5c6570] border border-[#2d343d]"
        >
          <p style={{ color: "#dc5252" }}>Past due balance: $420.00</p>
          <Button variant="primary" isLoading={true} size="md">
            Retry charge
          </Button>
        </div>
      </Panel>
    </main>
  );
}
