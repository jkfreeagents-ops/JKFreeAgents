import { Routes, Route, Link, useNavigate } from 'react-router-dom'
import PublicLeague from './pages/PublicLeague'
import ManagerLogin from './pages/ManagerLogin'
import CommissionerDashboard from './pages/CommissionerDashboard'
import Bids from './pages/Bids'
import ChangePin from './pages/ChangePin'
import { useAuth } from './context/AuthContext.jsx'

function App() {
  const { manager, logout } = useAuth()
  const navigate = useNavigate()

  function handleLogout() {
    logout()
    navigate('/')
  }

  return (
    <>
      <nav>
        <Link to="/">League</Link>
        {manager ? (
          <>
            <Link to="/bids">My Bids</Link>
            <Link to="/change-pin">Change PIN</Link>
            <span>Logged in as {manager.name}</span>
            <button type="button" onClick={handleLogout}>
              Log out
            </button>
          </>
        ) : (
          <Link to="/login">Manager Login</Link>
        )}
        <Link to="/commissioner">Commissioner</Link>
      </nav>
      <Routes>
        <Route path="/" element={<PublicLeague />} />
        <Route path="/login" element={<ManagerLogin />} />
        <Route path="/bids" element={<Bids />} />
        <Route path="/change-pin" element={<ChangePin />} />
        <Route path="/commissioner" element={<CommissionerDashboard />} />
      </Routes>
    </>
  )
}

export default App
