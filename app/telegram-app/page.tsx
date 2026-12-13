import { featureTelegramEnabled } from "@/lib/product-flags";
import { TelegramMiniApp } from "@/components/telegram/TelegramMiniApp";

export const dynamic = "force-dynamic";

export default function TelegramAppPage() {
  if (!featureTelegramEnabled()) {
    return (
      <main className="tg-app">
        <section className="tg-panel">
          <p className="tg-kicker">Galago</p>
          <h1>Telegram is turned off</h1>
          <p className="tg-muted">This Galago site is not offering the Telegram channel.</p>
        </section>
      </main>
    );
  }
  return <TelegramMiniApp />;
}
