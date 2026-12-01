import type { Metadata } from "next";
import { Suspense } from "react";
import { RouteFallback } from "@/components/route-fallback";
import { UnitDetail } from "@/components/unit-detail";

export const metadata: Metadata = {
  title: "Unit · WordPark",
};

export default function UnitPage() {
  return (
    <Suspense fallback={<RouteFallback label="正在准备 Unit…" />}>
      <UnitDetail />
    </Suspense>
  );
}
