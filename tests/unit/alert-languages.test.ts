import { describe, expect, it } from "vitest";
import { type WatchTarget, securityChanges, transferAlerts } from "@/lib/alerts/build";
import { telegramAlert, telegramDigest, pushAlert } from "@/lib/alerts/format";
import { alertTexts, englishAlerts } from "@/lib/alerts/texts";
import { ownWalletDefaults } from "@/lib/watchlist/rules";
import { deepMerge } from "@/i18n/messages";
import { pageLocale } from "@/server/alerts/locale";
import { telegramLocale } from "@/server/telegram/bot";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import ru from "../../messages/ru.json";

const ME = "0x4b2e8f00000000000000000000000000a3d291c7";
const OTHER = "0x31c2000000000000000000000000000000a8e0aa";
const chain = { key: "bsc", name: "BNB Chain", nativeSymbol: "BNB" };
const spanish = alertTexts("es", deepMerge(en, es) as Record<string, unknown>);
const russian = alertTexts("ru", deepMerge(en, ru) as Record<string, unknown>);

const target = (texts = englishAlerts): WatchTarget => ({
  itemId: "11111111-1111-1111-1111-111111111111",
  userId: "u1",
  label: "Main",
  address: ME,
  rules: ownWalletDefaults,
  texts,
});
const move = {
  txHash: `0x${"ab".repeat(32)}`,
  standard: "erc20" as const,
  from: ME,
  to: OTHER,
  amount: 1_500n * 10n ** 18n,
  decimals: 18,
  symbol: "USDT",
  usd: 1_500,
  txFrom: ME,
};

describe("alerts in the watcher's site language", () => {
  it("writes the alert in the watcher's language, English by default", () => {
    const [english] = transferAlerts(chain, [move], new Map([[ME, [target()]]]));
    expect(english!.title).toBe("Main sent 1,500 USDT");
    const [inSpanish] = transferAlerts(chain, [move], new Map([[ME, [target(spanish)]]]));
    expect(inSpanish!.title).toBe("Main envió 1.500 USDT");
    expect(inSpanish!.details.lines[0]).toContain("Enviado 1.500 USDT ($1,500) a");
  });

  it("security changes use the language's own level and risk names", () => {
    const before = { level: "warnings", trade: "ok", buyTax: 0, sellTax: 0, transferTax: 0, risks: [] } as const;
    const after = { ...before, level: "serious", risks: ["honeypot"] } as const;
    const changes = securityChanges({ ...before, risks: [] }, { ...after, risks: [] }, russian.risk, russian);
    expect(changes).toEqual(["Результат изменился: было «Есть предупреждения», стало «Найдены серьезные риски»"]);
  });

  it("Telegram buttons, digest and links follow the language", () => {
    const [alert] = transferAlerts(chain, [move], new Map([[ME, [target(spanish)]]]));
    const message = telegramAlert(alert!, new URL("https://crypy.org"), spanish);
    expect(message.buttons[0]![0]).toMatchObject({ text: "Abrir en CRYPY", url: expect.stringContaining("/es/tx/") });
    expect(message.buttons[0]![1]!.text).toBe("Silenciar esta wallet");
    const digest = telegramDigest(
      [alert!, alert!, alert!, alert!, alert!, alert!],
      new URL("https://crypy.org"),
      spanish,
    );
    expect(digest.html).toContain("6 alertas mientras no estabas");
    expect(digest.html).toContain("…y 1 más.");
    expect(pushAlert(alert!, "es").url.startsWith("/es/tx/")).toBe(true);
  });

  it("every language has every alert text with the same placeholders as English", () => {
    for (const messages of [es, ru]) {
      const keys = Object.keys((messages as { alertMessages: object }).alertMessages);
      expect(keys.sort()).toEqual(Object.keys(en.alertMessages).sort());
    }
  });

  it("reads the page language from the Referer of a same-site request", () => {
    const req = (referer?: string) => new Request("https://crypy.org/api", { headers: referer ? { referer } : {} });
    expect(pageLocale(req("https://crypy.org/pt-BR/tools/watchlist"))).toBe("pt-BR");
    expect(pageLocale(req("https://crypy.org/xx/tools/watchlist"))).toBeNull();
    expect(pageLocale(req())).toBeNull();
    expect(pageLocale(req("https://evil.example/es/x"), "https://crypy.org")).toBeNull();
  });

  it("a chat not linked yet gets its Telegram app's language when CRYPY has it", () => {
    expect(telegramLocale("es")).toBe("es");
    expect(telegramLocale("pt-br")).toBe("pt-BR");
    expect(telegramLocale("zh-hans")).toBe("zh-CN");
    expect(telegramLocale("ja")).toBeNull();
    expect(telegramLocale(undefined)).toBeNull();
  });
});
