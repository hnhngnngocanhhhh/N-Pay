import jsQR from "jsqr";

export async function readQR(image) {
  await image.waitFor();
  const pixels = await image.evaluate(async (img) => {
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return {
      width: canvas.width,
      height: canvas.height,
      bytes: Array.from(
        ctx.getImageData(0, 0, canvas.width, canvas.height).data,
      ),
    };
  });
  return jsQR(
    Uint8ClampedArray.from(pixels.bytes),
    pixels.width,
    pixels.height,
  );
}
