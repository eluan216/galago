import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideView } from "@/components/GuideView";
import { guideMetadata } from "@/lib/guide-metadata";
import { getNetworkGuide, networkGuideParams } from "@/lib/guides";

type Props = { params: Promise<{ network: string }> };

export function generateStaticParams() {
  return networkGuideParams();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { network } = await params;
  const guide = getNetworkGuide(network);
  if (!guide) return {};
  return guideMetadata(guide);
}

export default async function NetworkGuidePage({ params }: Props) {
  const { network } = await params;
  const guide = getNetworkGuide(network);
  if (!guide) notFound();
  return <GuideView guide={guide} />;
}
