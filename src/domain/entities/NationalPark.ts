export interface NationalPark {
  id: string
  name: string
  boundaryId: string
  voivodeships: string[]
  category: 'national' | 'landscape'
  description: string
}
