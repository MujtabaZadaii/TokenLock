import React from "react";
import { Button } from "../components/Button";

export function CheckoutCard() {
  return (
    <div className="bg-surface border border-border p-4 rounded-card">
      <h3 className="text-ink">Order summary</h3>
      <p style={{ color: "#a1aab5", background: "#16191d" }}>
        Annual workspace plan
      </p>
      <div className="bg-[#0f1114] text-[15px]">
        <span style={{ borderColor: "var(--surface-outline-v2)" }}>Total: $290</span>
      </div>
      <Button variant="solid" size="xl">
        Pay now
      </Button>
    </div>
  );
}
