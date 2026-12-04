"use client";

import { useEffect, useRef } from "react";
import type { Candle } from "@/lib/market/trades";

type Api = typeof import("lightweight-charts");
type ChartApi = ReturnType<Api["createChart"]>;

/** Theme colours from the page's CSS variables, so the chart follows light and dark themes. */
function colours() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    text: v("--muted-foreground", "#4e5768"),
    grid: v("--border", "#e1e5eb"),
    up: v("--low", "#1b7f4b"),
    down: v("--critical", "#c62828"),
  };
}

/** The chart draws on a canvas, which needs plain colours: #rrggbb gets 45% opacity, anything else stays. */
function faded(colour: string) {
  return /^#[0-9a-f]{6}$/i.test(colour) ? `${colour}73` : colour;
}

function priceFormatter(locale: string) {
  const big = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  const small = new Intl.NumberFormat(locale, { maximumSignificantDigits: 4 });
  return (value: number) => (Math.abs(value) >= 1 ? big.format(value) : small.format(value));
}

/**
 * Candlesticks and volume (TradingView Lightweight Charts, Apache-2.0; its attribution logo stays on). The library is
 * imported here only, and this component is loaded only on the Market tab, so other pages don't carry it.
 */
export function TokenMarketChart({ candles, locale }: { candles: Candle[]; locale: string }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<{
    api: ChartApi;
    price: ReturnType<ChartApi["addSeries"]>;
    volume: ReturnType<ChartApi["addSeries"]>;
    lib: Api;
  } | null>(null);
  const latest = useRef(candles);

  useEffect(() => {
    let disposed = false;
    let observer: MutationObserver | null = null;
    void import("lightweight-charts").then((lib) => {
      if (disposed || !box.current) return;
      const c = colours();
      const api = lib.createChart(box.current, {
        autoSize: true,
        layout: { background: { color: "transparent" }, textColor: c.text, attributionLogo: true },
        grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
        rightPriceScale: { borderColor: c.grid },
        timeScale: { borderColor: c.grid, timeVisible: true, secondsVisible: false },
        localization: { locale, priceFormatter: priceFormatter(locale) },
      });
      const price = api.addSeries(lib.CandlestickSeries, {
        upColor: c.up,
        downColor: c.down,
        wickUpColor: c.up,
        wickDownColor: c.down,
        borderVisible: false,
        priceFormat: { type: "custom", minMove: 1e-12, formatter: priceFormatter(locale) },
      });
      const volume = api.addSeries(lib.HistogramSeries, {
        priceScaleId: "",
        priceFormat: { type: "volume" },
        lastValueVisible: false,
        priceLineVisible: false,
      });
      volume.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
      chart.current = { api, price, volume, lib };
      draw(chart.current, latest.current);
      api.timeScale().fitContent();
      // Follow theme switches (the class on <html> changes).
      observer = new MutationObserver(() => {
        const n = colours();
        api.applyOptions({
          layout: { textColor: n.text },
          grid: { vertLines: { color: n.grid }, horzLines: { color: n.grid } },
        });
        price.applyOptions({ upColor: n.up, downColor: n.down, wickUpColor: n.up, wickDownColor: n.down });
        if (chart.current) draw(chart.current, latest.current);
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    });
    return () => {
      disposed = true;
      observer?.disconnect();
      chart.current?.api.remove();
      chart.current = null;
    };
  }, [locale]);

  useEffect(() => {
    latest.current = candles;
    if (chart.current) draw(chart.current, candles);
  }, [candles]);

  return <div ref={box} className="h-[360px] w-full" data-testid="market-chart" />;
}

interface Drawn {
  price: { setData: (data: never[]) => void };
  volume: { setData: (data: never[]) => void };
}

function draw(current: Drawn, list: Candle[]) {
  {
    const c = colours();
    type Time = import("lightweight-charts").UTCTimestamp;
    current.price.setData(
      list.map((k) => ({ time: k.time as Time, open: k.open, high: k.high, low: k.low, close: k.close })) as never[],
    );
    current.volume.setData(
      list.map((k) => ({
        time: k.time as Time,
        value: k.volume,
        color: faded(k.close >= k.open ? c.up : c.down),
      })) as never[],
    );
  }
}
