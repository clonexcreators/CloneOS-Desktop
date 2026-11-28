const images = new Map();
export function guideImage(pose) {
  if (!images.has(pose)) {
    const img = new Image();
    const ready = new Promise((resolve, reject) => {
      img.onload = () => resolve(img);
      img.onerror = () => {
        images.delete(pose);
        reject(Error("The guide portrait could not be opened."));
      };
    });
    images.set(pose, ready);
    img.src = "/guide/" + pose + ".webp";
  }
  return images.get(pose);
}
export async function guidePortrait(pose) {
  const img = await guideImage(pose);
  const c = document.createElement("canvas");
  c.width = 960;
  c.height = 1200;
  const g = c.getContext("2d");
  const backdrop = g.createRadialGradient(435, 390, 20, 460, 560, 850);
  backdrop.addColorStop(0, "#dde1cf");
  backdrop.addColorStop(0.57, "#aebbb0");
  backdrop.addColorStop(1, "#657975");
  g.fillStyle = backdrop;
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, (c.width - c.height) / 2, 0, c.height, c.height);
  return c.toDataURL("image/png");
}
