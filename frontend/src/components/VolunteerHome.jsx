import { useEffect, useState } from "react";
import { get, getLocation, post } from "../api";
import MapView from "./MapView";
import Notifications from "./Notifications";

export default function VolunteerHome({ user }) {
  const [open, setOpen] = useState([]);
  const [mine, setMine] = useState([]);
  const [otps, setOtps] = useState({});
  const [here, setHere] = useState(null);
  const [error, setError] = useState("");

  const load = () => {
    get(`/requests/nearby?volunteer_id=${user.id}`).then(setOpen).catch((e) => setError(e.message));
    get(`/requests/mine/${user.id}`).then(setMine).catch(() => {});
  };

  useEffect(() => {
    getLocation()
      .then(async (loc) => {
        setHere(loc);
        await post("/location", { user_id: user.id, ...loc });
        load();
      })
      .catch((e) => setError(e.message));
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, []);

  async function accept(id) {
    setError("");
    try { await post(`/requests/${id}/accept`, { volunteer_id: user.id }); load(); }
    catch (e) { setError(e.message); }
  }

  async function complete(id) {
    setError("");
    try {
      await post(`/requests/${id}/complete`, { volunteer_id: user.id, otp: otps[id] || "" });
      load();
    } catch (e) { setError(e.message); }
  }

  const active = mine.filter((r) => r.status === "assigned");
  const done = mine.filter((r) => r.status === "completed");

  return (
    <>
      {!user.verified && (
        <p className="panel note">Your account is waiting for admin verification. Log in again once you are verified.</p>
      )}
      {error && <p className="error">{error}</p>}

      <section className="panel">
        <h2>Requests near you</h2>
        {here && <MapView center={here} points={open.map((r) => ({ lat: r.lat, lng: r.lng, label: `${r.category}: ${r.text}` }))} />}
        {open.length === 0 && <p className="muted">No open requests nearby right now.</p>}
        {open.map((r) => (
          <div key={r.id} className="item">
            <strong>{r.category}</strong> from {r.requester}, {r.distance_km} km away
            {r.bundle_id && <span className="tag">Bundled with nearby requests</span>}
            <p>{r.text}</p>
            <button className="primary" onClick={() => accept(r.id)}>Accept</button>
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>My active tasks</h2>
        {active.length === 0 && <p className="muted">No active tasks.</p>}
        {active.map((r) => (
          <div key={r.id} className="item">
            <strong>{r.category}</strong> for {r.requester}
            <p>{r.text}</p>
            <label>OTP from the elderly person's screen
              <input value={otps[r.id] || ""} inputMode="numeric" maxLength={4}
                onChange={(e) => setOtps({ ...otps, [r.id]: e.target.value })} />
            </label>
            <button className="primary" onClick={() => complete(r.id)}>Confirm handover</button>
          </div>
        ))}
        {done.length > 0 && <p className="muted">{done.length} task(s) completed. Thank you!</p>}
      </section>

      <Notifications userId={user.id} />
    </>
  );
}
