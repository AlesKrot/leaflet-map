export interface TrainLeg {
  name: string
  operator?: string
  from: string
  to: string
  departure: Date
  arrival: Date
}

export interface TrainConnection {
  departure: Date
  arrival: Date
  legs: TrainLeg[]
}
