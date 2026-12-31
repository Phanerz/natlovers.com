"use client";

import {useEffect, useMemo} from "react";
import {MapContainer, Marker, TileLayer, useMap, useMapEvents} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export type Pin = {latitude: number; longitude: number};

const house = L.divIcon({
  className: "",
  html: '<div class="outlet-pin outlet-pin--main is-active" style="width:36px;height:36px"><svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" fill="currentColor"/></svg></div>',
  iconSize: [36, 36],
  iconAnchor: [18, 18]
});

function Follow({pin}: {pin: Pin | null}) {
  const map = useMap();
  useEffect(() => {
    if (pin) map.setView([pin.latitude, pin.longitude], Math.max(map.getZoom(), 16));
  }, [map, pin]);
  return null;
}

function Press({onPin}: {onPin: (pin: Pin) => void}) {
  useMapEvents({click: (event) => onPin(at(event.latlng))});
  return null;
}
const at = ({lat, lng}: L.LatLng): Pin => ({latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6))});

// A map with one pin: drag it, or press the right spot.
export default function PinMap({pin, onPin}: {pin: Pin | null; onPin: (pin: Pin) => void}) {
  const events = useMemo(() => ({dragend: (event: L.LeafletEvent) => onPin(at((event.target as L.Marker).getLatLng()))}), [onPin]);
  return (
    <MapContainer center={pin ? [pin.latitude, pin.longitude] : [-4.5, 112]} zoom={pin ? 16 : 5} scrollWheelZoom={false} className="h-full w-full">
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Follow pin={pin} />
      <Press onPin={onPin} />
      {pin ? <Marker draggable position={[pin.latitude, pin.longitude]} icon={house} eventHandlers={events} /> : null}
    </MapContainer>
  );
}
