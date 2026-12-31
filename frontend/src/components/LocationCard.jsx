import { CATEGORY_META, categoryKey, displayLocationName } from '../constants'
import Icon from './Icon'

export default function LocationCard({ location, onSelect, onDirections, isDestination }) {
  const key = categoryKey(location.category)
  const meta = CATEGORY_META[key] || {}
  return (
    <div
      className="location-card"
      style={{ background: isDestination ? 'var(--surface)' : undefined }}
    >
      <span className="category-tile" style={{ '--cat': meta.color }}><Icon name={key} /></span>
      <div className="location-info">
        {/* Covers the whole card (see .location-name::after), so tapping anywhere opens the place. */}
        <button type="button" className="location-name" onClick={() => onSelect(location)}>{displayLocationName(location)}</button>
        <div className="location-sub">{location.department || meta.label}</div>
      </div>
      <button
        className="go-button"
        onClick={() => onDirections(location)}
      >
        <Icon name="route" size={16} />
        Directions
      </button>
    </div>
  )
}
