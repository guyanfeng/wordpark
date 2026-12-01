import type { Metadata } from "next";
import { UnitsIndex } from "@/components/units-index";

export const metadata: Metadata = {
  title: "WordPark 单词公园：小学英语拼写练习",
};

export default function Home() {
  return <UnitsIndex />;
}
