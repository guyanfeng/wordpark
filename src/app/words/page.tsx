import type { Metadata } from "next";
import { Suspense } from "react";
import { RouteFallback } from "@/components/route-fallback";
import { WordsLibrary } from "@/components/words-library";

export const metadata: Metadata = {
  title: "词库 · WordPark",
};

export default function WordsPage() {
  return (
    <Suspense fallback={<RouteFallback label="正在准备词库…" />}>
      <WordsLibrary />
    </Suspense>
  );
}
