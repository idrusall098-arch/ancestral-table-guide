import RatingShieldClient from "@/components/RatingShieldClient";

export const dynamic = "force-dynamic";

export default async function OrderRatingPage({
  params,
}: {
  params: Promise<{ slug: string; orderCode: string }>;
}) {
  const { slug, orderCode } = await params;
  return <RatingShieldClient slug={slug} rawOrderCode={orderCode} />;
}
