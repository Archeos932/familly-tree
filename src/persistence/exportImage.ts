import themeCss from "../styles/theme.css?raw";

// Extrait automatiquement tous les noms de variables CSS (--xxx) déclarées
// dans theme.css plutôt qu'une liste codée en dur : une liste manuelle se
// désynchronise inévitablement à chaque nouvelle variable ajoutée (ce qui
// est arrivé — plusieurs variables ajoutées au fil des sessions n'y
// étaient jamais entrées), et certaines cartes/traits de l'arbre exporté se
// retrouvaient alors sans couleur correcte.
function extractCssVarNames(css: string): string[] {
  const names = new Set<string>();
  const re = /(--[a-zA-Z0-9-]+)\s*:/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) names.add(m[1]);
  return [...names];
}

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
  const varNames = extractCssVarNames(themeCss);
  const varsBlock = varNames
    .map((v) => `${v}: ${computed.getPropertyValue(v).trim() || "inherit"};`)
    .join(" ");

  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  // `themeCss` d'ABORD, notre bloc `:root` figeant les couleurs actuelles
  // ENSUITE : à spécificité égale, la règle la plus tardive du feuillet
  // l'emporte. Dans l'ordre inverse (comme c'était fait avant), le propre
  // `:root { ... }` de theme.css — toujours les couleurs du thème clair,
  // aucun `@media`/`[data-theme]` ne matchant sur ce SVG isolé — repassait
  // après et écrasait silencieusement les valeurs figées : un export fait
  // en thème sombre ressortait quand même avec les couleurs claires.
  style.textContent = `${themeCss}\n:root { ${varsBlock} }`;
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
