import { RunDetailConsole } from "./run-detail-console";

type DashboardRunDetailPageProps = {
  params: Promise<{ runId: string }>;
  searchParams: Promise<{ preview?: string }>;
};

export default async function DashboardRunDetailPage({
  params,
  searchParams,
}: DashboardRunDetailPageProps) {
  const { runId } = await params;
  const { preview } = await searchParams;
  return <RunDetailConsole runId={runId} openReportPreviewOnLoad={preview === "report"} />;
}
