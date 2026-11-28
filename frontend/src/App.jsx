import { useEffect, useState } from "react";
import { get } from "./api";
import Auth from "./components/Auth";
import ElderlyHome from "./components/ElderlyHome";
import VolunteerHome from "./components/VolunteerHome";
import FamilyHome from "./components/FamilyHome";
import AdminHome from "./components/AdminHome";

const HOMES = { elderly: ElderlyHome, volunteer: VolunteerHome, family: FamilyHome, admin: AdminHome };

export default function App() {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem("carebridge_user")); } catch { return null; }
  });

  function login(u) {
    localStorage.setItem("carebridge_user", JSON.stringify(u));
    setUser(u);
  }

  function logout() {
    localStorage.removeItem("carebridge_user");
    setUser(null);
  }

  // Refresh saved account details (for example, after an admin verifies a volunteer)
  useEffect(() => {
    if (user) get(`/users/${user.id}`).then(login).catch(logout);
  }, []);

  if (!user) return <Auth onLogin={login} />;

  const Home = HOMES[user.role];
  return (
    <div className="app">
      <header>
        <h1>CareBridge</h1>
        <div>
          <span>{user.name}</span>
          <button onClick={logout}>Log out</button>
        </div>
      </header>
      <main>
        <Home user={user} />
      </main>
    </div>
  );
}
