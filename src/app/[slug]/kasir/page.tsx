import CashierMonitorClient from "@/components/CashierMonitorClient";

export const dynamic = "force-dynamic";

export default async function CashierPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <CashierMonitorClient slug={slug} />;
}
