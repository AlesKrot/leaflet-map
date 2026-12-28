import { useEffect, useState } from 'react'

/** Loads data for one park. Mount the caller with a `key` per park to reset it between parks. */
export function useParkData<T>(load: (boundaryId: string) => Promise<T>, boundaryId: string) {
  const [state, setState] = useState<{ data?: T; failed: boolean }>({ failed: false })

  useEffect(() => {
    let active = true
    load(boundaryId)
      .then((data) => { if (active) setState({ data, failed: false }) })
      .catch((error: unknown) => {
        console.error('Nie udało się wczytać danych parku.', error)
        if (active) setState({ failed: true })
      })
    return () => { active = false }
  }, [load, boundaryId])

  return state
}
