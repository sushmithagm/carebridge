import { useEffect, useState } from "react";
import { get } from "../api";
import Notifications from "./Notifications";

export default function FamilyHome({ user }) {
  const [items, setItems] = useState([]);

  useEffect(() => {
    const load = () => get(`/emergencies/family/${user.id}`).then(setItems).catch(() => {});
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <section className="panel">
        <h2>Emergency alerts for your family</h2>
        <p className="muted">You see an alert here when your phone number is saved as an emergency contact.</p>
        {items.length === 0 && <p className="muted">No emergency alerts.</p>}
        {items.map((e) => (
          <div key={e.id} className="item alert">
            <strong>{e.name}</strong> pressed the Emergency button
            <p className="muted">{new Date(e.created_at).toLocaleString()}</p>
            {e.map_link ? <a className="btn" href={e.map_link} target="_blank" rel="noreferrer">See live location</a>
                        : <p>Location was not available. Please call.</p>}
          </div>
        ))}
      </section>
      <Notifications userId={user.id} />
    </>
  );
}
