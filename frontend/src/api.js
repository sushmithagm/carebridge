const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function call(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Something went wrong. Please try again.");
  return data;
}

export const get = (path) => call(path);
export const post = (path, body) => call(path, { method: "POST", body: JSON.stringify(body) });
export const del = (path) => call(path, { method: "DELETE" });

// Real device location. Rejects if the person blocks location access.
export function getLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("Location is not supported on this device"));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error("Please allow location access in your browser")),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}
