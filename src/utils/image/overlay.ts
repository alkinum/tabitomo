import type { OCRTextLocation } from './imageOcr';

/** Text remains usable when an image cannot be decoded or the browser
 * runs out of canvas memory. Do not publish a partially drawn bitmap. */
export async function translatedOverlay(
  data: string, ocrTexts: OCRTextLocation[], translations: string[], signal: AbortSignal,
): Promise<string | null> {
  if (!ocrTexts.length || !ocrTexts.every(item => item.rotate_rect?.length === 5
    && item.rotate_rect.every(Number.isFinite) && item.rotate_rect[2] > 0 && item.rotate_rect[3] > 0)) return null;
  const img = new Image();
  img.src = data;
  await img.decode();
  if (signal.aborted || !img.width || !img.height || img.width * img.height > 16_777_216) return null;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // Draw original image
  ctx.drawImage(img, 0, 0);

  // Overlay translated text
  ctx.textBaseline = 'middle';

  // Track occupied rectangles to avoid overlapping
  const occupiedRects: Array<{ x: number; y: number; width: number; height: number }> = [];

  // Helper function to check if two rectangles overlap
  const checkOverlap = (
    rect1: { x: number; y: number; width: number; height: number },
    rect2: { x: number; y: number; width: number; height: number }
  ): boolean => {
    return !(
      rect1.x + rect1.width < rect2.x ||
      rect2.x + rect2.width < rect1.x ||
      rect1.y + rect1.height < rect2.y ||
      rect2.y + rect2.height < rect1.y
    );
  };

  // Helper function to adjust position to avoid overlap
  const adjustPosition = (
    cx: number,
    cy: number,
    width: number,
    height: number,
    fontSize: number,
    minFontSize: number
  ): { cx: number; cy: number; fontSize: number; width: number; height: number } => {
    let adjusted = { cx, cy, fontSize, width, height };
    let attempts = 0;
    const maxAttempts = 20;

    while (attempts < maxAttempts) {
      const currentRect = {
        x: adjusted.cx - adjusted.width / 2,
        y: adjusted.cy - adjusted.height / 2,
        width: adjusted.width,
        height: adjusted.height
      };

      // Check if current position overlaps with any occupied rect
      const hasOverlap = occupiedRects.some(occupied => checkOverlap(currentRect, occupied));

      if (!hasOverlap) {
        return adjusted;
      }

      // First try to reduce font size (down to 90% of current, but not below minimum)
      if (attempts < 5 && adjusted.fontSize > minFontSize * 1.2) {
        const newFontSize = Math.max(minFontSize, adjusted.fontSize * 0.9);
        const scale = newFontSize / adjusted.fontSize;
        adjusted = {
          cx: adjusted.cx,
          cy: adjusted.cy,
          fontSize: newFontSize,
          width: adjusted.width * scale,
          height: adjusted.height * scale
        };
        attempts++;
        continue;
      }

      // Then try moving in different directions
      const offset = 10 * (attempts - 4);
      const directions = [
        { dx: 0, dy: -offset }, // up
        { dx: 0, dy: offset },  // down
        { dx: -offset, dy: 0 }, // left
        { dx: offset, dy: 0 },  // right
        { dx: -offset, dy: -offset }, // up-left
        { dx: offset, dy: -offset },  // up-right
        { dx: -offset, dy: offset },  // down-left
        { dx: offset, dy: offset },   // down-right
      ];

      for (const dir of directions) {
        const testPos = {
          cx: cx + dir.dx,
          cy: cy + dir.dy,
          fontSize: adjusted.fontSize,
          width: adjusted.width,
          height: adjusted.height
        };
        const testRect = {
          x: testPos.cx - testPos.width / 2,
          y: testPos.cy - testPos.height / 2,
          width: testPos.width,
          height: testPos.height
        };

        if (!occupiedRects.some(occupied => checkOverlap(testRect, occupied))) {
          adjusted = testPos;
          return adjusted;
        }
      }

      attempts++;
    }

    // If couldn't find non-overlapping position, return original
    return { cx, cy, fontSize, width, height };
  };

  translations.forEach((translatedText, index) => {
    const ocr = ocrTexts[index];

    // Skip if no location or rotate_rect data
    if (!ocr.rotate_rect || ocr.rotate_rect.length !== 5) {
      return;
    }

    const [cx, cy, width, height, angle] = ocr.rotate_rect;

    // Validate dimensions
    if (!ocr.rotate_rect.every(Number.isFinite) || width <= 0 || height <= 0) {
      return;
    }

    try {
      ctx.save();

      // Split text by newlines if present
      const lines = translatedText.split('\n');

      // Calculate appropriate font size
      const minFontSize = 12;
      const maxFontSize = 48;
      const baseFontSize = Math.min(width, height) * 0.5;
      const fontSize = Math.max(minFontSize, Math.min(baseFontSize / lines.length, maxFontSize));

      ctx.font = `${fontSize}px Arial`;

      // Function to wrap text within width
      const wrapText = (text: string, maxWidth: number): string[] => {
        const words = Array.from(text);
        const wrappedLines: string[] = [];
        let currentLine = '';

        for (const char of words) {
          const testLine = currentLine + char;
          const metrics = ctx.measureText(testLine);

          if (metrics.width > maxWidth && currentLine.length > 0) {
            wrappedLines.push(currentLine);
            currentLine = char;
          } else {
            currentLine = testLine;
          }
        }
        if (currentLine) {
          wrappedLines.push(currentLine);
        }
        return wrappedLines;
      };

      // Process all lines and wrap if needed
      const maxWidth = width * 0.9;
      const maxHeight = height * 0.9;
      const allWrappedLines: string[] = [];

      for (const line of lines) {
        const wrapped = wrapText(line, maxWidth);
        allWrappedLines.push(...wrapped);
      }

      // Calculate required dimensions
      const lineHeight = fontSize * 1.3;
      const totalHeight = allWrappedLines.length * lineHeight;
      const maxTextWidth = Math.max(...allWrappedLines.map(line => ctx.measureText(line).width));

      // Expand rect if needed to fit text at minimum readable size
      let finalWidth = width;
      let finalHeight = height;

      if (totalHeight > maxHeight || maxTextWidth > maxWidth) {
        const requiredWidth = maxTextWidth / 0.9;
        const requiredHeight = totalHeight / 0.9;

        finalWidth = Math.max(width, requiredWidth);
        finalHeight = Math.max(height, requiredHeight);
      }

      // Adjust position to avoid overlap (only adjust if angle is 0 or close to it)
      let adjustedCx = cx;
      let adjustedCy = cy;
      let adjustedFontSize = fontSize;
      let adjustedWidth = finalWidth;
      let adjustedHeight = finalHeight;

      if (Math.abs(angle || 0) < 5) {
        const adjusted = adjustPosition(cx, cy, finalWidth, finalHeight, fontSize, minFontSize);
        adjustedCx = adjusted.cx;
        adjustedCy = adjusted.cy;
        adjustedFontSize = adjusted.fontSize;
        adjustedWidth = adjusted.width;
        adjustedHeight = adjusted.height;

        // If font size was adjusted, recalculate text wrapping
        if (adjustedFontSize !== fontSize) {
          ctx.font = `${adjustedFontSize}px Arial`;

          // Recalculate wrapping with new font size
          const newMaxWidth = adjustedWidth * 0.9;
          const newAllWrappedLines: string[] = [];

          for (const line of lines) {
            const wrapped = wrapText(line, newMaxWidth);
            newAllWrappedLines.push(...wrapped);
          }

          // Update line height and total height
          const newLineHeight = adjustedFontSize * 1.3;
          const newTotalHeight = newAllWrappedLines.length * newLineHeight;

          // Update height if needed
          if (newTotalHeight > adjustedHeight * 0.9) {
            adjustedHeight = newTotalHeight / 0.9;
          }

          // Replace wrapped lines
          allWrappedLines.length = 0;
          allWrappedLines.push(...newAllWrappedLines);
        }
      }


      // Move to adjusted center and rotate
      ctx.translate(adjustedCx, adjustedCy);
      ctx.rotate(((angle || 0) * Math.PI) / 180);

      // Set font size (use adjusted if it was changed)
      ctx.font = `${adjustedFontSize}px Arial`;

      // Calculate line height with adjusted font size
      const adjustedLineHeight = adjustedFontSize * 1.3;

      // Fill background with semi-transparent white
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fillRect(-adjustedWidth / 2, -adjustedHeight / 2, adjustedWidth, adjustedHeight);

      // Draw text lines
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const startY = -(allWrappedLines.length - 1) * adjustedLineHeight / 2;

      allWrappedLines.forEach((line, i) => {
        ctx.fillText(line, 0, startY + i * adjustedLineHeight);
      });

      // Add to occupied rects
      occupiedRects.push({
        x: adjustedCx - adjustedWidth / 2,
        y: adjustedCy - adjustedHeight / 2,
        width: adjustedWidth,
        height: adjustedHeight
      });

    } finally {
      ctx.restore();
    }
  });

  const result = canvas.toDataURL();
  return result === 'data:,' ? null : result;
}
