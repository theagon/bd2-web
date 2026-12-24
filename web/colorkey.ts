// Deluxe items Unknown.anm (DiamondPurple) and GemPurple.anm use black
// (COLORKEY 0) instead of the default magenta key. The original engine keys
// values after 16-bit RGB565 conversion, so near-black values are keyed too.
export function keyOutBlack(data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < 8 && data[i + 1] < 4 && data[i + 2] < 8) data[i + 3] = 0
  }
}
