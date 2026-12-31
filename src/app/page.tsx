import type { Metadata } from "next";
import { TodayTrackerClient } from "@/components/today-tracker-client";

export const metadata: Metadata = {
  title: "Today",
};

export default function HomePage() {
  return <TodayTrackerClient />;
}
