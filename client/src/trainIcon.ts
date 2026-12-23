const SIZE = 56;

/** The icon is drawn at double resolution so it stays sharp on retina screens. */
export const TRAIN_ICON_PIXEL_RATIO = 2;

/** Draws a disc in the line's color with a white arrow pointing north. */
export function drawTrainIcon(color: string): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  const c = SIZE / 2;

  ctx.beginPath();
  ctx.arc(c, c, c - 3, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#fff";
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(c, c - 15);
  ctx.lineTo(c + 12, c + 12);
  ctx.lineTo(c, c + 6);
  ctx.lineTo(c - 12, c + 12);
  ctx.closePath();
  ctx.fillStyle = "#fff";
  ctx.fill();

  return ctx.getImageData(0, 0, SIZE, SIZE);
}
