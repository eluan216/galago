import { GuideView } from "@/components/GuideView";
import { guideMetadata } from "@/lib/guide-metadata";
import { getGuide } from "@/lib/guides";

const guide = getGuide("/airtime-data-bills");

export const metadata = guideMetadata(guide);

export default function AirtimeDataBillsPage() {
  return <GuideView guide={guide} />;
}
