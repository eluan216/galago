import { GuideView } from "@/components/GuideView";
import { guideMetadata } from "@/lib/guide-metadata";
import { getGuide } from "@/lib/guides";

const guide = getGuide("/pay-bills-with-usdt");

export const metadata = guideMetadata(guide);

export default function PayBillsWithUsdtPage() {
  return <GuideView guide={guide} />;
}
