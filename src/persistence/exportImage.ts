import themeCss from "../styles/theme.css?raw";

const EXPORTED_VARS = [
  "--bg", "--bg-canvas", "--surface", "--surface-2", "--border", "--text",
  "--text-muted", "--accent", "--accent-contrast", "--male", "--female",
  "--unknown", "--mourning", "--union-node", "--edge", "--edge-dashed",
];

function buildStandaloneSvg(
  svgEl: SVGSVGElement,
  bounds: { minX: number; minY: number; width: number; height: number },
  padding = 40
): string {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  // ne garder que le contenu du groupe transformé (nœuds + arêtes), sans le
  // pan/zoom courant : on réapplique un viewBox correspondant aux bornes
  // réelles du graphe.
  const inner = clone.querySelector("g");
  if (inner) inner.removeAttribute("transform");

  const computed = getComputedStyle(document.documentElement);
  const varsBlock = EXPORTED_VARS.map(
    (v) => `${v}: ${computed.getPropertyValue(v).trim() || "inherit"};`
  ).join(" ");

  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = `:root { ${varsBlock} }\n${themeCss}`;
  clone.insertBefore(style, clone.firstChild);

  const w = bounds.width + padding * 2;
  const h = bounds.height + padding * 2;
  clone.setAttribute("width", String(w));
  clone.setAttribute("height", String(h));
  clone.setAttribute(
    "viewBox",
    `${bounds.minX - padding} ${bounds.minY - padding} ${w} ${h}`
  );
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");

  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bg.setAttribute("x", String(bounds.minX - padding));
  bg.setAttribute("y", String(bounds.minY - padding));
  bg.setAttribute("width", String(w));
  bg.setAttribute("height", String(h));
  bg.setAttribute("fill", computed.getPropertyValue("--bg-canvas").trim() || "#fff");
  clone.insertBefore(bg, style.nextSibling);

  return new XMLSerializer().serializeToString(clone);
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportSvgFile(
  svgEl: SVGSVGElement,
  bounds: { minX: number; minY: number; width: number; height: number },
  fileName: string
) {
  const svgString = buildStandaloneSvg(svgEl, bounds);
  const blob = new Blob([svgString], { type: "image/svg+xml" });
  triggerDownload(blob, fileName.endsWith(".svg") ? fileName : `${fileName}.svg`);
}

export async function exportPngFile(
  svgEl: SVGSVGElement,
  bounds: { minX: number; minY: number; width: number; height: number },
  fileName: string,
  scale = 2
) {
  const svgString = buildStandaloneSvg(svgEl, bounds);
  const svgBlob = new Blob([svgString], { type: "image/svg+xml" });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = new Image();
    const loaded = new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = reject;
    });
    img.src = url;
    await loaded;
    const w = (bounds.width + 80) * scale;
    const h = (bounds.height + 80) * scale;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, w, h);
    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png")
    );
    if (blob) triggerDownload(blob, fileName.endsWith(".png") ? fileName : `${fileName}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
