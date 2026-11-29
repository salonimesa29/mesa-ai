import CampaignRoom from "@/components/CampaignRoom";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CampaignRoom id={id} />;
}
