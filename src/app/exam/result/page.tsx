import type { Metadata } from "next";
import { Suspense } from "react";
import { ExamResultRoute } from "@/components/exam-result-route";
import { RouteFallback } from "@/components/route-fallback";

export const metadata: Metadata = {
  title: "考试结束 · WordPark",
};

export default function ExamResultPage() {
  return (
    <Suspense fallback={<RouteFallback label="正在读取考试结果…" />}>
      <ExamResultRoute />
    </Suspense>
  );
}
