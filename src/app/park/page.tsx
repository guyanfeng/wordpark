import type { Metadata } from "next";
import { ParkMap } from "@/components/park-map";

export const metadata: Metadata = {
  title: "小公园 · WordPark",
};

export default function ParkPage() {
  return <ParkMap />;
}
