import type { Shelter } from '../domain/entities/ParkOverview'
import type { useLabels } from './i18n'

export function shelterKind({ kind }: Shelter, text: ReturnType<typeof useLabels>): string {
  return { mountain: text.shelterMountain, unstaffed: text.shelterUnstaffed, hostel: text.shelterHostel }[kind]
}
