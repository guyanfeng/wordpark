import type { Metadata } from "next";
import { Suspense } from "react";
import { PracticeRoute } from "@/components/practice-route";
import { RouteFallback } from "@/components/route-fallback";

export const metadata: Metadata = {
  title: "练习 · WordPark",
};

export default function PracticePage() {
  return (
    <Suspense
      fallback={<RouteFallback focused label="正在准备这一轮…" />}
    >
      <PracticeRoute />
    </Suspense>
  );
}
