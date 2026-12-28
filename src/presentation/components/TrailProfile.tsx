import { useContext, useEffect, useMemo, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { ParkTrail } from '../../domain/entities/ParkOverview'
import { getTerrain } from '../../app/dependencies'
import { buildElevationProfile, reverseProfile } from '../../application/use-cases/elevationProfile'
import type { ProfilePoint } from '../../application/use-cases/elevationProfile'
import { useParkData } from '../hooks/useParkData'
import { formatNumber, LanguageContext, useLabels } from '../i18n'
import { showProfilePoint } from '../profilePoint'

const width = 320
const height = 96
/** A flat trail keeps a flat line instead of filling the whole chart. */
const minimumRange = 60

function nearestPoint(points: ProfilePoint[], km: number): number {
  let low = 0
  let high = points.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (points[middle].km < km) low = middle + 1
    else high = middle
  }
  return low > 0 && km - points[low - 1].km < points[low].km - km ? low - 1 : low
}

/** Height chart of a trail. Mount with a `key` per trail. */
export function TrailProfile({ trail, boundaryId }: { trail: ParkTrail; boundaryId: string }) {
  const text = useLabels()
  const language = useContext(LanguageContext)
  const { data: grid, failed } = useParkData(getTerrain, boundaryId)
  const [reversed, setReversed] = useState(false)
  const [active, setActive] = useState<number | null>(null)
  const upward = useMemo(() => grid && buildElevationProfile(grid, trail.lines), [grid, trail])
  const profile = useMemo(() => (upward && reversed ? reverseProfile(upward) : upward), [upward, reversed])
  const points = useMemo(() => profile?.parts.flat() ?? [], [profile])

  useEffect(() => () => showProfilePoint(null), [])

  if (!profile) {
    return <p className="trail-profile data-note" role="status">{failed ? text.loadError : profile === null ? text.noProfile : text.loading}</p>
  }

  const range = Math.max(profile.maximum - profile.minimum, minimumRange)
  const bottom = (profile.maximum + profile.minimum - range) / 2
  const x = (km: number) => km / profile.lengthKm * width
  const y = (metres: number) => height - 4 - (metres - bottom) / range * (height - 8)
  const metres = (value: number) => `${formatNumber(value, language, 0)} m`
  const rounded = (value: number) => metres(Math.round(value / 10) * 10)
  const current = active === null ? undefined : points[active]
  const describe = (point: ProfilePoint) => `${formatNumber(point.km, language)} km · ${metres(point.height)}`

  const show = (index: number | null) => {
    setActive(index)
    showProfilePoint(index === null ? null : points[index].position)
  }
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const share = Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1)
    show(nearestPoint(points, share * profile.lengthKm))
  }
  const step = (event: KeyboardEvent) => {
    const size = Math.max(1, Math.round(points.length / 50))
    const from = active ?? 0
    const target = { ArrowRight: from + size, ArrowUp: from + size, ArrowLeft: from - size, ArrowDown: from - size, Home: 0, End: points.length - 1 }[event.key]
    if (target === undefined) return
    event.preventDefault()
    show(Math.min(Math.max(target, 0), points.length - 1))
  }

  return (
    <div className="trail-profile">
      <dl className="profile-facts">
        <div><dt>{text.ascent}</dt><dd>↗ ≈ {rounded(profile.ascent)}</dd></div>
        <div><dt>{text.descent}</dt><dd>↘ ≈ {rounded(profile.descent)}</dd></div>
        <div><dt>{text.heightRange}</dt><dd>{formatNumber(profile.minimum, language, 0)}–{metres(profile.maximum)}</dd></div>
      </dl>
      <p className="profile-readout">{current ? describe(current) : text.profileHint}</p>
      <div
        className="profile-chart"
        role="slider"
        tabIndex={0}
        aria-label={text.profile}
        aria-valuemin={0}
        aria-valuemax={Math.round(profile.lengthKm * 1000)}
        aria-valuenow={Math.round((current?.km ?? 0) * 1000)}
        aria-valuetext={describe(current ?? points[0])}
        onPointerDown={follow}
        onPointerMove={follow}
        onPointerLeave={(event) => { if (event.pointerType !== 'touch') show(null) }}
        onKeyDown={step}
        onBlur={() => show(null)}
      >
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {profile.parts.map((part) => {
            const line = part.map((point) => `${x(point.km).toFixed(1)},${y(point.height).toFixed(1)}`).join('L')
            const first = x(part[0].km).toFixed(1)
            return (
              <g key={part[0].km}>
                <path className="profile-area" d={`M${first},${height}L${line}V${height}Z`} />
                <path className="profile-line" d={`M${line}`} />
              </g>
            )
          })}
          {profile.parts.slice(1).map((part) => (
            <line key={part[0].km} className="profile-gap" x1={x(part[0].km)} x2={x(part[0].km)} y1={0} y2={height} />
          ))}
          {current && <line className="profile-cursor" x1={x(current.km)} x2={x(current.km)} y1={0} y2={height} />}
        </svg>
        {current && <span className="profile-dot" style={{ left: `${x(current.km) / width * 100}%`, top: `${y(current.height) / height * 100}%` }} />}
      </div>
      <div className="profile-axis"><span>0 km · {metres(points[0].height)}</span><span>{describe(points[points.length - 1])}</span></div>
      <button type="button" className="profile-reverse" onClick={() => { show(null); setReversed(!reversed) }}>⇄ {text.reverseProfile}</button>
      {!profile.complete && <p className="data-note">{text.profileCut}</p>}
      {profile.parts.length > 1 && <p className="data-note">{text.profileGaps}</p>}
      <p className="data-note">{text.terrainSource} {grid?.cell} m</p>
    </div>
  )
}
