import type { Metadata } from "next";
import { Suspense } from "react";
import { PracticeResultRoute } from "@/components/practice-result-route";
import { RouteFallback } from "@/components/route-fallback";

export const metadata: Metadata = {
  title: "本轮完成 · WordPark",
};

export default function PracticeResultPage() {
  return (
    <Suspense fallback={<RouteFallback label="正在读取本轮结果…" />}>
      <PracticeResultRoute />
    </Suspense>
  );
}
