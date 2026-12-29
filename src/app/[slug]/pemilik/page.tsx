import OwnerPanelClient from "@/components/OwnerPanelClient";

export const dynamic = "force-dynamic";

export default async function OwnerPanelPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <OwnerPanelClient slug={slug} />;
}
