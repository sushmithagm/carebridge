import { useEffect, useState } from "react";
import { get, post } from "../api";

export default function AdminHome({ user }) {
  const [volunteers, setVolunteers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [emergencies, setEmergencies] = useState([]);
  const [feedback, setFeedback] = useState([]);

  const load = () => {
    const id = user.id;
    get(`/admin/volunteers?admin_id=${id}`).then(setVolunteers).catch(() => {});
    get(`/admin/requests?admin_id=${id}`).then(setRequests).catch(() => {});
    get(`/admin/emergencies?admin_id=${id}`).then(setEmergencies).catch(() => {});
    get(`/admin/feedback?admin_id=${id}`).then(setFeedback).catch(() => {});
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, []);

  const verify = (id) => post(`/admin/volunteers/${id}/verify?admin_id=${user.id}`, {}).then(load);

  return (
    <>
      <section className="panel">
        <h2>Volunteer verification</h2>
        {volunteers.length === 0 && <p className="muted">No volunteers have registered yet.</p>}
        {volunteers.map((v) => (
          <div key={v.id} className="row">
            <span>{v.name} ({v.phone})</span>
            {v.verified ? <span className="tag">Verified</span>
                        : <button className="primary" onClick={() => verify(v.id)}>Verify</button>}
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>Emergency alerts</h2>
        {emergencies.length === 0 && <p className="muted">No emergency alerts.</p>}
        {emergencies.map((e) => (
          <div key={e.id} className="item alert">
            <strong>{e.name}</strong>, {new Date(e.created_at).toLocaleString()}
            {e.map_link && <p><a href={e.map_link} target="_blank" rel="noreferrer">Open location</a></p>}
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>Request monitoring</h2>
        {requests.length === 0 && <p className="muted">No requests yet.</p>}
        {requests.map((r) => (
          <div key={r.id} className="item">
            <strong>{r.category}</strong> from {r.requester}: {r.text}
            <p className="muted">{r.status}{r.volunteer ? `, volunteer ${r.volunteer}` : ""}</p>
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>Feedback</h2>
        {feedback.length === 0 && <p className="muted">No feedback yet.</p>}
        {feedback.map((f) => (
          <p key={f.id}>Request {f.request_id}: {f.rating} out of 5</p>
        ))}
      </section>
    </>
  );
}
