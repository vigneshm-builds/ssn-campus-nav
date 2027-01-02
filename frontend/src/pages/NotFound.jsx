import { Link } from 'react-router-dom'
import { useScheduleOff } from '../hooks/useScheduleOff'

export default function NotFound() {
  const scheduleOff = useScheduleOff({ confirmEnabled: true })

  return (
    <div className="page-not-found">
      <h1>Page not found</h1>
      <div className="page-not-found-links">
        <Link to="/">Back to campus map</Link>
        {scheduleOff === false && <Link to="/events">View schedule</Link>}
      </div>
    </div>
  )
}
