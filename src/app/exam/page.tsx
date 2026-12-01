import type { Metadata } from "next";
import { Suspense } from "react";
import { ExamRoute } from "@/components/exam-route";
import { RouteFallback } from "@/components/route-fallback";

export const metadata: Metadata = {
  title: "考试 · WordPark",
};

export default function ExamPage() {
  return (
    <Suspense fallback={<RouteFallback focused label="正在准备考试…" />}>
      <ExamRoute />
    </Suspense>
  );
}
