const semiMajorAxis = 6378137
const flattening = 1 / 298.257222101
const scale = 0.9993
const centralMeridian = 19
const falseEasting = 500_000
const falseNorthing = -5_300_000

/** Projects WGS84 degrees to PL-1992 metres (EPSG:2180), the system of the GUGiK elevation data. */
export function toPl1992(longitude: number, latitude: number): [easting: number, northing: number] {
  const e2 = flattening * (2 - flattening)
  const phi = latitude * Math.PI / 180
  const sin = Math.sin(phi)
  const cos = Math.cos(phi)
  const t = Math.tan(phi) ** 2
  const ep2 = e2 / (1 - e2)
  const c = ep2 * cos * cos
  const n = semiMajorAxis / Math.sqrt(1 - e2 * sin * sin)
  const a = (longitude - centralMeridian) * Math.PI / 180 * cos
  const m = semiMajorAxis * (
    (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi
    - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * phi)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * phi)
    - 35 * e2 ** 3 / 3072 * Math.sin(6 * phi))
  const easting = n * (a + (1 - t + c) * a ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * ep2) * a ** 5 / 120)
  const northing = m + n * Math.tan(phi) * (
    a * a / 2 + (5 - t + 9 * c + 4 * c * c) * a ** 4 / 24
    + (61 - 58 * t + t * t + 600 * c - 330 * ep2) * a ** 6 / 720)
  return [falseEasting + scale * easting, falseNorthing + scale * northing]
}

/** The inverse of `toPl1992`, found by correcting a first guess; exact to well under a metre. */
export function fromPl1992(easting: number, northing: number): [longitude: number, latitude: number] {
  let longitude = centralMeridian
  let latitude = 52
  for (let round = 0; round < 6; round += 1) {
    const [currentEasting, currentNorthing] = toPl1992(longitude, latitude)
    latitude += (northing - currentNorthing) / 111_200
    longitude += (easting - currentEasting) / (111_320 * Math.cos(latitude * Math.PI / 180))
  }
  return [longitude, latitude]
}
