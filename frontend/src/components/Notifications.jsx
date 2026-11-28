import { useEffect, useState } from "react";
import { get } from "../api";

export default function Notifications({ userId }) {
  const [items, setItems] = useState([]);

  useEffect(() => {
    const load = () => get(`/notifications/${userId}`).then(setItems).catch(() => {});
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [userId]);

  return (
    <section className="panel">
      <h2>Notifications</h2>
      {items.length === 0 && <p className="muted">Nothing new yet.</p>}
      {items.map((n) => (
        <p key={n.id} className="note">{n.message}</p>
      ))}
    </section>
  );
}
