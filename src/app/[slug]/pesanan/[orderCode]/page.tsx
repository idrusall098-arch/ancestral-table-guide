import OrderStatusClient from "@/components/OrderStatusClient";

export const dynamic = "force-dynamic";

export default async function OrderStatusPage({
  params,
}: {
  params: Promise<{ slug: string; orderCode: string }>;
}) {
  const { slug, orderCode } = await params;
  return <OrderStatusClient slug={slug} rawOrderCode={orderCode} />;
}
