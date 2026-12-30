export type Frame = { width: number; height: number; rgba: Uint8Array };
export type Lock = { source: Frame; keep: Uint8Array };

// One byte per pixel. Later layers win where locks overlap.
export function restore(candidate: Frame, layers: readonly Lock[]): Frame {
  const { width, height } = candidate;
  const count = width * height;
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    candidate.rgba.length !== count * 4
  )
    throw Error("Invalid RGBA frame");
  const rgba = new Uint8Array(candidate.rgba);
  for (const { source, keep } of layers) {
    if (
      source.width !== width ||
      source.height !== height ||
      source.rgba.length !== count * 4 ||
      keep.length !== count
    )
      throw Error("Misaligned layer");
    // Pack only aligned RGBA views. Slices may begin at an odd byte offset.
    const packed =
      source.rgba.byteOffset % 4 === 0
        ? new Uint32Array(source.rgba.buffer, source.rgba.byteOffset, count)
        : null;
    const output = new Uint32Array(rgba.buffer);
    for (let i = 0; i < count; i++) {
      if (keep[i] === 0) continue;
      if (keep[i] !== 255) throw Error("Expected a binary keep mask");
      if (packed) {
        output[i] = packed[i];
        continue;
      }
      const offset = i * 4;
      rgba.set(source.rgba.subarray(offset, offset + 4), offset);
    }
  }
  return { width, height, rgba };
}
