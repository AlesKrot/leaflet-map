function stationSlug(name: string): string {
  return name
    .toLocaleLowerCase('pl-PL')
    .replaceAll('ł', 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Opens KOLEO with stations, date and time filled in. An unknown station leads to its home page. */
export function koleoLink(from: string, to: string, date: string, time: string): string {
  return `https://koleo.pl/rozklad-pkp/${stationSlug(from)}/${stationSlug(to)}/${date.split('-').reverse().join('-')}_${time}/all/all`
}
