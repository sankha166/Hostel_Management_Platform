import { Spinner } from "@/components/Loading";
import { useEffect, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Link } from "react-router-dom";
import { Crosshair, ExternalLink, MapPin, Search } from "lucide-react";
import { toast } from "sonner";
import { ListingContacts } from "./ListingContacts";
import type { PropertyCard } from "@/lib/types";

const PIN = L.divIcon({
  className: "",
  html: '<div style="width:34px;height:34px;border-radius:50% 50% 50% 0;background:var(--color-brand);transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 6px 16px color-mix(in srgb,var(--color-brand) 45%,transparent)"></div>',
  iconSize: [34, 34], iconAnchor: [17, 34],
});
const INDIA_CENTER: [number, number] = [22.5726, 88.3639];

export const googleMapsUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;

/** Extract coordinates from a pasted Google Maps link (…/@lat,lng,… or ?q=lat,lng or !3dlat!4dlng). */
export function parseGoogleMapsLink(url: string): [number, number] | null {
  const pats = [/@(-?\d+\.\d+),(-?\d+\.\d+)/, /[?&](?:q|query|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/];
  for (const p of pats) { const m = url.match(p); if (m) return [Number(m[1]), Number(m[2])]; }
  return null;
}

function ClickToMove({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}
function FlyTo({ pos }: { pos: [number, number] | null }) {
  const map = useMap();
  useEffect(() => { if (pos) map.flyTo(pos, Math.max(map.getZoom(), 16), { duration: 0.6 }); }, [pos, map]);
  return null;
}

export function MapPicker({ lat, lng, query, onChange }: {
  lat: number | null; lng: number | null; query: string; onChange: (lat: number, lng: number, mapsUrl: string) => void;
}) {
  const pos: [number, number] | null = lat != null && lng != null ? [lat, lng] : null;
  const [fly, setFly] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const set = (a: number, b: number, doFly = false) => { onChange(a, b, googleMapsUrl(a, b)); if (doFly) setFly([a, b]); };

  async function locate() {
    if (!query.trim()) { toast.error("Fill the address, city and PIN first"); return; }
    setBusy(true);
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(query)}`);
      const j = (await r.json()) as { lat: string; lon: string }[];
      if (!j.length) toast.error("Couldn't find that address — drag the pin or paste a Google Maps link");
      else { set(Number(j[0].lat), Number(j[0].lon), true); toast.success("Pin placed — drag it to the exact gate"); }
    } catch { toast.error("Map search unavailable — drag the pin instead"); }
    setBusy(false);
  }
  function useLink() {
    const c = parseGoogleMapsLink(link);
    if (!c) { toast.error("That link has no coordinates — open the place in Google Maps and copy the URL from the address bar"); return; }
    set(c[0], c[1], true); toast.success("Location taken from Google Maps link");
  }
  function gps() {
    if (!navigator.geolocation) { toast.error("Location not available on this device"); return; }
    navigator.geolocation.getCurrentPosition((p) => set(p.coords.latitude, p.coords.longitude, true), () => toast.error("Location permission denied"));
  }

  return (
    <div className="space-y-3" data-testid="map-picker">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void locate()} disabled={busy} className="btn-pill !py-2 text-xs" data-testid="map-locate-address-button">{busy ? <Spinner inverse /> : <Search className="h-3.5 w-3.5" />}Find address on map</button>
        <button type="button" onClick={gps} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-2 text-xs font-semibold text-ink hover:border-violet-brand" data-testid="map-use-my-location-button"><Crosshair className="h-3.5 w-3.5" />Use my location</button>
      </div>
      <div className="relative z-0 h-72 overflow-hidden rounded-2xl ring-1 ring-line">
        <MapContainer center={pos ?? INDIA_CENTER} zoom={pos ? 16 : 5} scrollWheelZoom className="h-full w-full">
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <ClickToMove onPick={(a, b) => set(a, b)} />
          <FlyTo pos={fly} />
          {pos && <Marker position={pos} icon={PIN} draggable eventHandlers={{ dragend: (e) => { const ll = (e.target as L.Marker).getLatLng(); set(ll.lat, ll.lng); } }} />}
        </MapContainer>
        {!pos && <div className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-ink shadow">Click the map to drop a pin</div>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="…or paste a Google Maps link" className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-violet-brand" data-testid="map-google-link-input" />
        <button type="button" onClick={useLink} className="rounded-full border border-line bg-white px-3 py-2 text-xs font-semibold hover:border-violet-brand" data-testid="map-google-link-apply">Use link</button>
      </div>
      {pos ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-ink-2" data-testid="map-coordinates"><MapPin className="h-3.5 w-3.5 text-violet-brand" />{pos[0].toFixed(5)}, {pos[1].toFixed(5)}
          <a href={googleMapsUrl(pos[0], pos[1])} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-violet-brand hover:underline" data-testid="map-open-google-link">Open in Google Maps<ExternalLink className="h-3 w-3" /></a></p>
      ) : <p className="text-xs text-[#B45309]">A map pin is required so students can find your property.</p>}
    </div>
  );
}

/** Read-only map for detail pages. */
export function MapView({ lat, lng }: { lat: number; lng: number }) {
  return (
    <div className="relative z-0 h-56 overflow-hidden rounded-2xl ring-1 ring-line" data-testid="map-view">
      <MapContainer center={[lat, lng]} zoom={15} scrollWheelZoom={false} className="h-full w-full">
        <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Marker position={[lat, lng]} icon={PIN} />
      </MapContainer>
    </div>
  );
}

function FitProperties({ properties }: { properties: PropertyCard[] }) {
  const map = useMap();
  useEffect(() => {
    const points = properties.flatMap((p) => p.lat != null && p.lng != null ? [[p.lat, p.lng] as [number, number]] : []);
    if (points.length === 1) map.setView(points[0], 13);
    if (points.length > 1) map.fitBounds(L.latLngBounds(points).pad(0.15), { maxZoom: 13 });
  }, [map, properties]);
  return null;
}

export function PropertyMap({ properties }: { properties: PropertyCard[] }) {
  const located = properties.filter((p) => p.lat != null && p.lng != null);
  const center: [number, number] = located.length ? [located[0].lat!, located[0].lng!] : INDIA_CENTER;
  return (
    <div className="relative z-0 h-[420px] overflow-hidden rounded-2xl border border-line bg-white sm:h-[520px]" data-testid="property-results-map">
      <MapContainer center={center} zoom={located.length ? 11 : 5} scrollWheelZoom className="h-full w-full">
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <FitProperties properties={located} />
        {located.map((p) => (
          <Marker key={p.id} position={[p.lat!, p.lng!]} icon={PIN}>
            <Popup>
              <div className="min-w-36">
                <p className="font-semibold">{p.name}</p>
                <p className="text-xs">{p.city} · ₹{p.price_from.toLocaleString("en-IN")}/month</p>
                <ListingContacts property={p} />
                <Link to={`/property/${p.id}`} className="mt-1 inline-block text-xs font-semibold text-violet-brand">View details</Link>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      {located.length === 0 && <div className="absolute inset-x-4 bottom-4 rounded-xl bg-white/95 p-3 text-center text-sm text-ink-2 shadow">Map locations are not available for these listings yet.</div>}
    </div>
  );
}
