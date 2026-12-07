"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { addressFromQr } from "@/lib/search/qr-address";

export interface QrStrings {
  scan: string;
  title: string;
  hint: string;
  unsupported: string;
  denied: string;
  noAddress: string;
  close: string;
}

/** The browser's own QR decoder (Chrome, Edge, Android, newer Safari); not in TypeScript's DOM types yet. */
interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
type DetectorClass = new (options: { formats: string[] }) => Detector;

/**
 * F-213: reads a wallet address from a QR code with the camera. Loaded only when the visitor clicks "Scan QR"; the
 * camera starts only then and stops when an address is found or the dialog closes. Frames are decoded in the browser by
 * its built-in BarcodeDetector; nothing is uploaded. Browsers without it get a plain message.
 */
export default function QrScanner({
  strings,
  onAddress,
  onClose,
}: {
  strings: QrStrings;
  onAddress: (address: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const Detector = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  const [error, setError] = useState<string | null>(Detector ? null : strings.unsupported);
  const [seenOther, setSeenOther] = useState(false);
  // The parent passes a new callback each render; the camera must not restart for that.
  const found = useRef(onAddress);
  useEffect(() => {
    found.current = onAddress;
  }, [onAddress]);

  useEffect(() => {
    if (!Detector) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const detector = new Detector({ formats: ["qr_code"] });
    const tick = async () => {
      if (stopped || !video.current) return;
      try {
        const codes = video.current.readyState >= 2 ? await detector.detect(video.current) : [];
        for (const code of codes) {
          const address = addressFromQr(code.rawValue);
          if (address) {
            stopped = true;
            found.current(address);
            return;
          }
          setSeenOther(true);
        }
      } catch {
        // A frame that can't be read: try the next one.
      }
      timer = setTimeout(tick, 250);
    };
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((s) => {
        stream = s;
        if (stopped) return;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => {});
        }
        void tick();
      })
      .catch(() => setError(strings.denied));
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [Detector, strings.denied]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={strings.title}
      data-testid="qr-scanner"
      className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl border bg-card p-4 text-start shadow-lg">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-sans text-base font-semibold">{strings.title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={strings.close}
            className="grid size-11 place-items-center rounded-lg hover:bg-muted"
            autoFocus
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        {error ? (
          <p role="alert" className="text-sm">
            {error}
          </p>
        ) : (
          <>
            <video ref={video} muted playsInline className="aspect-square w-full rounded-xl bg-muted object-cover" />
            <p className="mt-2 text-xs text-muted-foreground" role="status">
              {seenOther ? strings.noAddress : strings.hint}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
