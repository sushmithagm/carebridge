import { useState } from "react";
import { post } from "../api";

export default function Auth({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", phone: "", password: "", role: "elderly", admin_code: "" });
  const [error, setError] = useState("");
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      if (mode === "register") {
        await post("/register", form);
      }
      const user = await post("/login", { phone: form.phone, password: form.password });
      onLogin(user);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="auth">
      <h1>CareBridge</h1>
      <p className="muted">Neighbours helping elders, one request at a time.</p>
      <form onSubmit={submit} className="panel">
        <h2>{mode === "login" ? "Log in" : "Create your account"}</h2>
        {mode === "register" && (
          <>
            <label>Your name<input value={form.name} onChange={set("name")} required /></label>
            <label>I am a
              <select value={form.role} onChange={set("role")}>
                <option value="elderly">Elderly citizen who needs help</option>
                <option value="volunteer">Volunteer</option>
                <option value="family">Family member</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            {form.role === "admin" && (
              <label>Admin code<input value={form.admin_code} onChange={set("admin_code")} /></label>
            )}
          </>
        )}
        <label>Phone number (with country code, like 919876543210)
          <input value={form.phone} onChange={set("phone")} required />
        </label>
        <label>Password
          <input type="password" value={form.password} onChange={set("password")} required />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" type="submit">{mode === "login" ? "Log in" : "Create account"}</button>
        <button type="button" className="link" onClick={() => setMode(mode === "login" ? "register" : "login")}>
          {mode === "login" ? "New here? Create an account" : "Already have an account? Log in"}
        </button>
      </form>
    </main>
  );
}
