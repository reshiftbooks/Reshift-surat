"use client";

import { Suspense } from "react";
import SellFlow from "@/components/SellFlow";

export default function SellPage() {
  return (
    <main className="page">
      <Suspense fallback={null}>
        <SellFlow />
      </Suspense>
    </main>
  );
}
