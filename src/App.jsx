import { Routes, Route, Link } from 'react-router-dom'
import PublicLeague from './pages/PublicLeague'
import ManagerLogin from './pages/ManagerLogin'
import CommissionerDashboard from './pages/CommissionerDashboard'

function App() {
  return (
    <>
      <nav>
        <Link to="/">League</Link>
        <Link to="/login">Manager Login</Link>
        <Link to="/commissioner">Commissioner</Link>
      </nav>
      <Routes>
        <Route path="/" element={<PublicLeague />} />
        <Route path="/login" element={<ManagerLogin />} />
        <Route path="/commissioner" element={<CommissionerDashboard />} />
      </Routes>
    </>
  )
}

export default App
