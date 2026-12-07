const path = require("node:path");
const sharp = require("sharp");

const supportedExtensions = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"]);
const maxPixels = 80 * 1000 * 1000;
const supportedFormats = new Set(["gif", "png", "jpeg", "webp", "bmp"]);

function validatePath(filePath) {
  if (typeof filePath !== "string" || !path.isAbsolute(filePath)) {
    throw new Error("O caminho da imagem é inválido.");
  }
  const resolvedPath = path.resolve(filePath);
  if (!supportedExtensions.has(path.extname(resolvedPath).toLowerCase())) {
    throw new Error("Escolha uma imagem PNG, JPG, GIF, WebP ou BMP.");
  }
  return resolvedPath;
}

function validateRemovalSettings(color, tolerance) {
  if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) {
    throw new Error("Escolha uma cor de fundo válida.");
  }
  if (!Number.isInteger(tolerance) || tolerance < 0 || tolerance > 255) {
    throw new Error("A tolerância deve estar entre 0 e 255.");
  }
}

function validateManualEdits(frameEdits, width, height, pages) {
  const frameCount = pages || 1;
  if (frameEdits === undefined || (Array.isArray(frameEdits) && frameEdits.length === 0)) {
    return Array.from({ length: frameCount }, () => []);
  }
  if (!Array.isArray(frameEdits)) {
    throw new Error("Os ajustes manuais enviados são inválidos.");
  }

  const editsByFrame = frameEdits.every(Array.isArray)
    ? frameEdits
    : Array.from({ length: frameCount }, () => frameEdits);
  if (editsByFrame.length !== frameCount) {
    throw new Error("A quantidade de quadros editados não corresponde à imagem.");
  }

  let pointCount = 0;
  let strokeCount = 0;
  for (const strokes of editsByFrame) {
    if (!Array.isArray(strokes)) {
      throw new Error("Os ajustes de um quadro são inválidos.");
    }
    strokeCount += strokes.length;
    if (strokeCount > 500) throw new Error("Há pinceladas demais nos ajustes manuais.");
    for (const stroke of strokes) {
      if (!stroke || !["erase", "restore"].includes(stroke.mode) ||
          !Number.isFinite(stroke.size) || stroke.size <= 0 ||
          stroke.size > Math.max(width, height) ||
          !Array.isArray(stroke.points) || !stroke.points.length) {
        throw new Error("Um dos pincéis manuais é inválido.");
      }
      pointCount += stroke.points.length;
      if (pointCount > 10000) throw new Error("Há pontos demais nos ajustes manuais.");
      for (const point of stroke.points) {
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
            point.x < 0 || point.y < 0 || point.x > width || point.y > height) {
          throw new Error("Um ponto de edição está fora dos limites da imagem.");
        }
      }
    }
  }
  return editsByFrame;
}

async function inspectImage(filePath) {
  const sourcePath = validatePath(filePath);
  const metadata = await sharp(sourcePath, { animated: true }).metadata();
  if (!metadata.width || !metadata.height || !supportedFormats.has(metadata.format)) {
    throw new Error("Não foi possível ler esse formato de imagem.");
  }
  const isGif = metadata.format === "gif";
  const pages = isGif ? metadata.pages || 1 : 1;
  const height = metadata.pageHeight || metadata.height;
  if (metadata.width * height * pages > maxPixels) {
    throw new Error("A imagem ou animação é grande demais para processar com segurança.");
  }
  return { filePath: sourcePath, format: metadata.format, isGif, pages, width: metadata.width, height, metadata };
}

async function sampleColor(filePath, x, y) {
  const image = await inspectImage(filePath);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) ||
      x < 0 || y < 0 || x >= image.width || y >= image.height) {
    throw new Error("A posição selecionada está fora da imagem.");
  }
  const pixel = await sharp(image.filePath, { page: 0 })
    .extract({ left: x, top: y, width: 1, height: 1 })
    .removeAlpha()
    .raw()
    .toBuffer();
  return "#" + Array.from(pixel.subarray(0, 3), (channel) => channel.toString(16).padStart(2, "0")).join("");
}

async function extractFrame(filePath, frameIndex, thumbnail = false) {
  const image = await inspectImage(filePath);
  if (!Number.isSafeInteger(frameIndex) || frameIndex < 0 || frameIndex >= image.pages) {
    throw new Error("O quadro selecionado não existe.");
  }
  let pipeline = sharp(image.filePath, { page: frameIndex }).ensureAlpha();
  if (thumbnail) {
    pipeline = pipeline.resize({
      width: 180,
      height: 140,
      fit: "inside",
      withoutEnlargement: true
    });
  }
  return pipeline.png().toBuffer();
}

function paintBrush(mask, width, height, point, radius, value) {
  const edgeRadius = radius + 0.5;
  const left = Math.max(0, Math.floor(point.x - edgeRadius));
  const right = Math.min(width - 1, Math.ceil(point.x + edgeRadius));
  const top = Math.max(0, Math.floor(point.y - edgeRadius));
  const bottom = Math.min(height - 1, Math.ceil(point.y + edgeRadius));
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const dx = x + 0.5 - point.x;
      const dy = y + 0.5 - point.y;
      const coverage = Math.max(0, Math.min(1, edgeRadius - Math.hypot(dx, dy)));
      if (coverage > 0) mask[y * width + x] = Math.round(value * coverage);
    }
  }
}

function rasterizeStrokes(strokes, width, height) {
  const mask = new Int16Array(width * height);
  strokes.forEach((stroke) => {
    const radius = stroke.size / 2;
    const value = stroke.mode === "erase" ? -255 : 255;
    const spacing = Math.max(1, radius * 0.5);
    paintBrush(mask, width, height, stroke.points[0], radius, value);
    for (let index = 1; index < stroke.points.length; index += 1) {
      const start = stroke.points[index - 1];
      const end = stroke.points[index];
      const distance = Math.hypot(end.x - start.x, end.y - start.y);
      const steps = Math.max(1, Math.ceil(distance / spacing));
      for (let step = 1; step <= steps; step += 1) {
        const ratio = step / steps;
        paintBrush(mask, width, height, {
          x: start.x + (end.x - start.x) * ratio,
          y: start.y + (end.y - start.y) * ratio
        }, radius, value);
      }
    }
  });
  return mask;
}

async function removeBackground(filePath, color, tolerance, strokes) {
  validateRemovalSettings(color, tolerance);
  const image = await inspectImage(filePath);
  const editsByFrame = validateManualEdits(strokes, image.width, image.height, image.pages);
  const hasRestoration = editsByFrame.some((edits) =>
    edits.some((stroke) => stroke.mode === "restore")
  );

  const raw = await sharp(image.filePath, { animated: image.isGif })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const outputHeight = image.height * image.pages;
  if (raw.info.channels !== 4 || raw.info.width !== image.width || raw.info.height !== outputHeight) {
    throw new Error("Não foi possível decodificar todos os quadros da imagem.");
  }

  const framePixelCount = image.width * image.height;
  const originalAlpha = hasRestoration ? new Uint8Array(framePixelCount * image.pages) : null;
  const target = [
    parseInt(color.slice(1, 3), 16),
    parseInt(color.slice(3, 5), 16),
    parseInt(color.slice(5, 7), 16)
  ];
  for (let index = 0; index < raw.data.length; index += 4) {
    const pixelIndex = index / 4;
    if (originalAlpha) originalAlpha[pixelIndex] = raw.data[index + 3];
    const distance = Math.max(
      Math.abs(raw.data[index] - target[0]),
      Math.abs(raw.data[index + 1] - target[1]),
      Math.abs(raw.data[index + 2] - target[2])
    );
    if (distance <= tolerance) raw.data[index + 3] = 0;
  }

  for (let frame = 0; frame < image.pages; frame += 1) {
    const strokesForFrame = editsByFrame[frame];
    if (!strokesForFrame.length) continue;
    const editMask = rasterizeStrokes(strokesForFrame, image.width, image.height);
    const frameOffset = frame * framePixelCount;
    for (let pixel = 0; pixel < framePixelCount; pixel += 1) {
      const edit = editMask[pixel];
      if (!edit) continue;
      const alphaIndex = (frameOffset + pixel) * 4 + 3;
      const coverage = Math.abs(edit) / 255;
      const currentAlpha = raw.data[alphaIndex];
      raw.data[alphaIndex] = edit < 0
        ? Math.round(currentAlpha * (1 - coverage))
        : Math.round(currentAlpha + (originalAlpha[frameOffset + pixel] - currentAlpha) * coverage);
    }
  }

  const rawOptions = { width: raw.info.width, height: raw.info.height, channels: 4 };
  if (image.isGif && image.pages > 1) rawOptions.pageHeight = image.height;
  let pipeline = sharp(raw.data, { raw: rawOptions });
  if (image.isGif) {
    pipeline = pipeline.gif({
      loop: image.metadata.loop || 0,
      delay: image.metadata.delay,
      effort: 7,
      dither: 0,
      keepDuplicateFrames: true
    });
  } else {
    pipeline = pipeline.png();
  }
  return {
    ...image,
    buffer: await pipeline.toBuffer()
  };
}

module.exports = {
  inspectImage,
  sampleColor,
  extractFrame,
  removeBackground,
  validateRemovalSettings,
  validateManualEdits
};
