/**
 * Client-side utilities to export any rendered D3 <svg> element as a standalone
 * vector (.svg), high-resolution raster (.png), or embeddable HTML/data-URI snapshot.
 */

export function serializeD3Svg(svgEl: SVGSVGElement): {
  svgString: string;
  width: number;
  height: number;
} {
  const rect = svgEl.getBoundingClientRect();
  const width = Math.max(
    1,
    Math.round(Number(svgEl.getAttribute("width")) || rect.width || 800)
  );
  const height = Math.max(
    1,
    Math.round(Number(svgEl.getAttribute("height")) || rect.height || 400)
  );

  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.setAttribute("viewBox", `0 0 ${width} ${height}`);

  // Ensure crisp readable fonts outside the page CSS context
  const styleEl = document.createElementNS("http://www.w3.org/2000/svg", "style");
  styleEl.textContent = `
    text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  `;
  clone.insertBefore(styleEl, clone.firstChild);

  // Add solid white background behind chart
  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bg.setAttribute("x", "0");
  bg.setAttribute("y", "0");
  bg.setAttribute("width", String(width));
  bg.setAttribute("height", String(height));
  bg.setAttribute("fill", "#ffffff");
  clone.insertBefore(bg, styleEl.nextSibling);

  const serializer = new XMLSerializer();
  const svgString = `<?xml version="1.0" encoding="UTF-8"?>\n${serializer.serializeToString(clone)}`;
  return { svgString, width, height };
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadChartSvg(svgEl: SVGSVGElement, filename = "chart.svg") {
  const { svgString } = serializeD3Svg(svgEl);
  const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  triggerDownload(blob, filename);
}

export async function renderSvgToPngBlob(
  svgEl: SVGSVGElement,
  scale = 2
): Promise<Blob> {
  const { svgString, width, height } = serializeD3Svg(svgEl);
  const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Failed to rasterize chart SVG."));
      image.src = svgUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("PNG encoding failed."))),
        "image/png"
      );
    });
    return pngBlob;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export async function downloadChartPng(
  svgEl: SVGSVGElement,
  filename = "chart.png"
): Promise<void> {
  const blob = await renderSvgToPngBlob(svgEl, 2);
  triggerDownload(blob, filename);
}
