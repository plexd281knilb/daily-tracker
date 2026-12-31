import type { Metadata } from "next";
import { ReportClient } from "@/components/report-client";

export const metadata: Metadata = {
  title: "Doctor Report",
};

export default function ReportPage() {
  return <ReportClient />;
}
