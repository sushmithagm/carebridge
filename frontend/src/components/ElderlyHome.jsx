import { useEffect, useState } from "react";
import { del, get, getLocation, post } from "../api";
import MapView from "./MapView";
import Notifications from "./Notifications";

export default function ElderlyHome({ user }) {
  const [text, setText] = useState("");
  const [requests, setRequests] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [contactForm, setContactForm] = useState({ name: "", phone: "" });
  const [volunteers, setVolunteers] = useState([]);
  const [here, setHere] = useState(null);
  const [alertInfo, setAlertInfo] = useState(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");

  const loadRequests = () => get(`/requests/user/${user.id}`).then(setRequests).catch(() => {});
  const loadContacts = () => get(`/contacts/${user.id}`).then(setContacts).catch(() => {});

  useEffect(() => {
    loadRequests();
    loadContacts();
    const timer = setInterval(loadRequests, 10000);
    getLocation()
      .then(async (loc) => {
        setHere(loc);
        await post("/location", { user_id: user.id, ...loc });
        setVolunteers(await get(`/volunteers/nearby?lat=${loc.lat}&lng=${loc.lng}`));
      })
      .catch((e) => setError(e.message));
    return () => clearInterval(timer);
  }, []);

  function startVoice() {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) return setError("Voice input works in Chrome or Edge. Please type instead.");
    const rec = new Speech();
    rec.lang = "en-IN";
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onresult = (e) => setText((t) => (t ? t + " " : "") + e.results[0][0].transcript);
    rec.start();
  }

  async function sendRequest() {
    setError("");
    try {
      const loc = await getLocation();
      await post("/requests", { user_id: user.id, text, ...loc });
      setText("");
      loadRequests();
    } catch (e) {
      setError(e.message);
    }
  }

  async function emergency() {
    if (!window.confirm("Send an emergency alert to your emergency contacts?")) return;
    setError("");
    let loc = null;
    try { loc = await getLocation(); } catch { /* alert is still sent without a location */ }
    try {
      const result = await post("/emergency", { user_id: user.id, lat: loc?.lat ?? null, lng: loc?.lng ?? null });
      setAlertInfo(result);
      window.open(result.alerts[0].whatsapp, "_blank");
    } catch (e) {
      setError(e.message);
    }
  }

  async function addContact(e) {
    e.preventDefault();
    try {
      await post("/contacts", { user_id: user.id, ...contactForm });
      setContactForm({ name: "", phone: "" });
      loadContacts();
    } catch (err) {
      setError(err.message);
    }
  }

  async function rate(id, rating) {
    await post("/feedback", { request_id: id, user_id: user.id, rating, comment: "" });
    loadRequests();
  }

  return (
    <>
      <button className="emergency" onClick={emergency}>Emergency</button>
      {error && <p className="error">{error}</p>}

      {alertInfo && (
        <section className="panel alert">
          <h2>Alert ready. Tap to send to each contact</h2>
          {alertInfo.alerts.map((a) => (
            <div key={a.phone} className="row">
              <strong>{a.name}</strong>
              <a className="btn" href={a.whatsapp} target="_blank" rel="noreferrer">WhatsApp</a>
              <a className="btn" href={a.sms}>Message</a>
              <a className="btn" href={a.call}>Call</a>
            </div>
          ))}
        </section>
      )}

      <section className="panel">
        <h2>What help do you need?</h2>
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="For example: I need medicine from the pharmacy" />
        <div className="row">
          <button onClick={startVoice}>{listening ? "Listening..." : "Speak"}</button>
          <button className="primary" onClick={sendRequest} disabled={!text.trim()}>Send request</button>
        </div>
      </section>

      <section className="panel">
        <h2>My requests</h2>
        {requests.length === 0 && <p className="muted">You have not asked for help yet.</p>}
        {requests.map((r) => (
          <div key={r.id} className="item">
            <strong>{r.category}</strong>: {r.text}
            <p className="muted">
              {r.status === "open" && "Waiting for a volunteer"}
              {r.status === "assigned" && `${r.volunteer} is on the way`}
              {r.status === "completed" && "Completed"}
            </p>
            {r.status === "assigned" && <p className="otp">OTP: {r.otp}</p>}
            {r.status === "completed" && !r.rated && (
              <div className="row">
                <span>Rate your volunteer:</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} onClick={() => rate(r.id, n)}>{n}</button>
                ))}
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>Emergency contacts</h2>
        {contacts.length === 0 && <p className="muted">Add at least one contact so the Emergency button works.</p>}
        {contacts.map((c) => (
          <div key={c.id} className="row">
            <span>{c.name} ({c.phone})</span>
            <button onClick={() => del(`/contacts/${c.id}`).then(loadContacts)}>Remove</button>
          </div>
        ))}
        <form onSubmit={addContact}>
          <label>Name<input value={contactForm.name} required
            onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} /></label>
          <label>Phone (with country code)<input value={contactForm.phone} required
            onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })} /></label>
          <button className="primary" type="submit">Save contact</button>
        </form>
      </section>

      <section className="panel">
        <h2>Volunteers near you</h2>
        {here ? <MapView center={here} points={volunteers.map((v) => ({ ...v, label: `${v.name} (${v.distance_km} km)` }))} />
              : <p className="muted">Allow location access to see volunteers near you.</p>}
        {here && volunteers.length === 0 && <p className="muted">No verified volunteers within 10 km yet.</p>}
      </section>

      <Notifications userId={user.id} />
    </>
  );
}
