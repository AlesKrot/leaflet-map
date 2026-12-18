export async function loadGeoJsonAsset<T>(filename: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${filename}`)
  if (!response.ok) throw new Error(`Nie udało się wczytać ${filename} (${response.status})`)

  const bytes = new Uint8Array(await response.arrayBuffer())
  const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b
  if (!isGzip) return JSON.parse(new TextDecoder().decode(bytes)) as T
  if (typeof DecompressionStream === 'undefined') throw new Error('Przeglądarka nie obsługuje dekompresji danych GeoJSON.')

  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return JSON.parse(await new Response(stream).text()) as T
}
