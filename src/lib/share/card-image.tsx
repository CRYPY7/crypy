import { ImageResponse } from "next/og";
import { ogSize } from "@/lib/og";
import type { CardText } from "./card-text";

const TONE = { danger: "#f05252", warning: "#f5a524", neutral: "#5b9bff" } as const;

/**
 * F-237: the shareable card as a PNG (1200×630, the size X and Telegram preview). English only: the image font
 * covers Latin script; the page around it is translated.
 */
export function cardImage(c: CardText, cacheSeconds: number) {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 64,
        background: "#0b0d12",
        color: "#e8eaf0",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <svg width="52" height="52" viewBox="0 0 28 28" fill="none">
          <path d="M14 2 25 8v12L14 26 3 20V8z" stroke="#5b9bff" strokeWidth="2" />
          <path d="M9.5 14.5l3 3 6-7" stroke="#5b9bff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span style={{ fontSize: 36, fontWeight: 700, letterSpacing: 4 }}>CRYPY</span>
        <span style={{ marginLeft: "auto", fontSize: 26, color: "#9aa3b5" }}>{c.eyebrow}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <span style={{ fontSize: 54, fontWeight: 700 }}>{c.title}</span>
        <span style={{ fontSize: 44, fontWeight: 700, color: TONE[c.tone] }}>{c.headline}</span>
      </div>
      <div style={{ display: "flex", gap: 20 }}>
        {c.facts.map((f) => (
          <div
            key={f.label}
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              border: "2px solid #262b36",
              borderRadius: 18,
              padding: "16px 22px",
            }}
          >
            <span style={{ fontSize: 24, color: "#9aa3b5" }}>{f.label}</span>
            {/* Words and dates ("Renounced", "2027-06-01") get a smaller size than counts, to fit their box. */}
            <span style={{ fontSize: f.value.length > 9 ? 34 : 48, fontWeight: 700 }}>{f.value}</span>
          </div>
        ))}
      </div>
      <span style={{ fontSize: 22, color: "#9aa3b5" }}>{c.footer} · crypy.org</span>
    </div>,
    { ...ogSize, headers: { "Cache-Control": `public, max-age=${cacheSeconds}` } },
  );
}
