import { GuideView } from "@/components/GuideView";
import { guideMetadata } from "@/lib/guide-metadata";
import { getGuide } from "@/lib/guides";

const guide = getGuide("/hold-and-release");

export const metadata = guideMetadata(guide);

export default function HoldAndReleasePage() {
  return <GuideView guide={guide} />;
}
