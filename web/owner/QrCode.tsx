import { encodeQR } from "qr";
import { useMemo, useRef } from "react";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";

/** Modules of empty space that scanners need around the code. */
const BORDER = 4;
/** Pixels per module in the saved picture, enough to print it about 10 cm wide. */
const SCALE = 24;

/** Drawn here, in the browser. A service that draws QR codes would get to know the link. */
export function QrCode({ url }: { url: string }) {
  const picture = useRef<HTMLAnchorElement>(null);
  const rows = useMemo(() => encodeQR(url, "raw", { ecc: "medium", border: BORDER }), [url]);
  const dark = rows.flatMap((row, y) => row.flatMap((on, x) => (on ? [{ x, y }] : [])));

  async function save() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = rows.length * SCALE;
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "white";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.fillStyle = "black";
    for (const { x, y } of dark) pen.fillRect(x * SCALE, y * SCALE, SCALE, SCALE);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
    if (!blob || !picture.current) return;
    const address = URL.createObjectURL(blob);
    picture.current.href = address;
    picture.current.click();
    // Not at once, because the browser reads it only after this function is done.
    setTimeout(() => URL.revokeObjectURL(address), 60_000);
  }

  return (
    <div className="mt-4 max-w-80 rounded-2xl border border-line bg-white p-4">
      <svg
        role="img"
        aria-label={m.qr_code()}
        viewBox={`0 0 ${rows.length} ${rows.length}`}
        shapeRendering="crispEdges"
        className="w-full"
      >
        <path d={dark.map(({ x, y }) => `M${x} ${y}h1v1h-1z`).join("")} />
      </svg>
      <p className="text-sm text-muted">{m.qr_hint()}</p>
      <Button look="quiet" className="-ml-2" onClick={() => void save()}>
        {m.save_picture()}
      </Button>
      {/* Named without the organiser's private label, because the picture may be passed on. */}
      <a ref={picture} download="wishlist-qr.png" hidden />
    </div>
  );
}
