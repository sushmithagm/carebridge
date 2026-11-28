import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";

// Free OpenStreetMap map. "points" are other places to show: { lat, lng, label }.
export default function MapView({ center, points = [] }) {
  return (
    <MapContainer
      key={`${center.lat}-${center.lng}`}
      center={[center.lat, center.lng]}
      zoom={14}
      style={{ height: 300, borderRadius: 14 }}
    >
      <TileLayer
        attribution="&copy; OpenStreetMap contributors"
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <CircleMarker center={[center.lat, center.lng]} radius={11} pathOptions={{ color: "#0f4c5c" }}>
        <Popup>You are here</Popup>
      </CircleMarker>
      {points.map((p, i) => (
        <CircleMarker key={i} center={[p.lat, p.lng]} radius={9} pathOptions={{ color: "#2a9d6f" }}>
          <Popup>{p.label}</Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
