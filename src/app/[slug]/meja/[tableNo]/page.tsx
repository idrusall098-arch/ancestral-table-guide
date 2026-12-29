import MenuTableClient from "@/components/MenuTableClient";

export const dynamic = "force-dynamic";

export default async function TableMenuPage({
  params,
}: {
  params: Promise<{ slug: string; tableNo: string }>;
}) {
  const { slug, tableNo } = await params;
  return <MenuTableClient slug={slug} tableNo={decodeURIComponent(tableNo)} />;
}
