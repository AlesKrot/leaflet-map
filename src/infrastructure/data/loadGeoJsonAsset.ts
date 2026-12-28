/** Loads a file from `public/data` and unpacks it when it is gzipped. */
export async function loadAssetBytes(filename: string): Promise<Uint8Array> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${filename}`)
  if (!response.ok) throw new Error(`Nie udało się wczytać ${filename} (${response.status})`)

  const bytes = new Uint8Array(await response.arrayBuffer())
  const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b
  if (!isGzip) return bytes
  if (typeof DecompressionStream === 'undefined') throw new Error('Przeglądarka nie obsługuje dekompresji danych.')

  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function loadGeoJsonAsset<T>(filename: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await loadAssetBytes(filename))) as T
}
