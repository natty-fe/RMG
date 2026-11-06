import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

// Where a map opens before it knows of any place
const COUNTRY = { center: [9.145, 40.49], zoom: 6 }

// OpenStreetMap has the most complete free street data for Ethiopia. With a MapTiler key
// (VITE_MAPTILER_KEY, free tier) the same OSM streets come as sharper tiles, and satellite
// gets street and place names drawn over it. Without a key the maps still work.
const MAPTILER_KEY = import.meta.env.VITE_MAPTILER_KEY
const MAPTILER_STYLES = { standard: ['streets-v2', 'png'], dark: ['streets-v2-dark', 'png'], satellite: ['hybrid', 'jpg'] }

const createBaseLayer = (style) => {
  if (MAPTILER_KEY) {
    const [name, ext] = MAPTILER_STYLES[style] ?? MAPTILER_STYLES.standard
    return L.tileLayer(`https://api.maptiler.com/maps/${name}/256/{z}/{x}/{y}.${ext}?key=${encodeURIComponent(MAPTILER_KEY)}`, {
      maxZoom: 20,
      attribution: '&copy; <a href="https://www.maptiler.com/copyright/">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    })
  }
  if (style === 'satellite') {
    return L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    })
  }
  // Dark without a key: the same OpenStreetMap streets, darkened in the browser (map-tiles-dark in
  // index.css). CARTO's dark tiles used to be free but now stamp "API KEY" over the map.
  return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    className: style === 'dark' ? 'map-tiles-dark' : '',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  })
}

const pin = (label, active) =>
  L.divIcon({
    className: '',
    iconSize: [34, 42],
    iconAnchor: [17, 42],
    html: `<span style="display:grid;place-items:center;width:34px;height:34px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${active ? '#a16207' : '#b91c1c'};border:3px solid #fff;box-shadow:0 3px 8px rgb(0 0 0/.4)"><span style="transform:rotate(45deg);color:#fff;font:700 13px system-ui">${label}</span></span>`,
  })

function useMap(ref, onReady, initialStyle = 'standard') {
  useEffect(() => {
    const map = L.map(ref.current, { scrollWheelZoom: false, attributionControl: true }).setView(COUNTRY.center, COUNTRY.zoom)
    const baseLayer = createBaseLayer(initialStyle).addTo(map)
    onReady(map, baseLayer)
    // The box can change size after the map starts, as when its styles load
    const watch = new ResizeObserver(() => map.invalidateSize())
    watch.observe(ref.current)
    return () => {
      watch.disconnect()
      map.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one map for the life of the component
  }, [])
}

// Restaurants on a map. Tapping a pin calls onSelect with that place's id.
export function PlacesMap({ places, onSelect, me, className = 'h-72', mapStyle = 'standard' }) {
  const box = useRef(null)
  const map = useRef(null)
  const layer = useRef(null)
  const baseLayer = useRef(null)
  const activeStyle = useRef(mapStyle)
  useMap(box, (m, tiles) => {
    map.current = m
    baseLayer.current = tiles
    activeStyle.current = mapStyle
    layer.current = L.layerGroup().addTo(m)
  }, mapStyle)
  useEffect(() => {
    if (!map.current || activeStyle.current === mapStyle) return
    baseLayer.current.remove()
    baseLayer.current = createBaseLayer(mapStyle).addTo(map.current)
    activeStyle.current = mapStyle
  }, [mapStyle])
  useEffect(() => {
    layer.current.clearLayers()
    const spots = places.filter((p) => p.lat && p.lng)
    spots.forEach((p, i) => {
      const marker = L.marker([p.lat, p.lng], { icon: pin(i + 1), title: p.label, alt: p.label, keyboard: true }).addTo(layer.current)
      // A text node, never HTML: the name is whatever the restaurant typed
      marker.bindTooltip(Object.assign(document.createElement('span'), { textContent: p.label }))
      if (onSelect) marker.on('click', () => onSelect(p.id))
    })
    if (me) L.circleMarker([me.lat, me.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#1d4ed8', fillOpacity: 1 }).addTo(layer.current)
    const all = [...spots.map((p) => [p.lat, p.lng]), ...(me ? [[me.lat, me.lng]] : [])]
    if (all.length) map.current.fitBounds(all, { padding: [40, 40], maxZoom: 15 })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onSelect is the same action each render
  }, [places, me])
  return <div ref={box} className={`relative z-0 w-full overflow-hidden rounded-2xl bg-muted ${className}`} />
}

// Choosing a place: tap the map or drag the pin
export function PinPicker({ value, onChange, className = 'h-64' }) {
  const box = useRef(null)
  const map = useRef(null)
  const marker = useRef(null)
  const change = useRef(onChange)
  change.current = onChange

  const place = (lat, lng) => {
    if (marker.current) return marker.current.setLatLng([lat, lng])
    marker.current = L.marker([lat, lng], { icon: pin('', true), draggable: true }).addTo(map.current)
    marker.current.on('dragend', () => {
      const at = marker.current.getLatLng()
      change.current({ lat: Number(at.lat.toFixed(6)), lng: Number(at.lng.toFixed(6)) })
    })
  }
  useMap(box, (m) => {
    map.current = m
    m.on('click', (e) => {
      const next = { lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) }
      place(next.lat, next.lng)
      change.current(next)
    })
  })
  useEffect(() => {
    if (!value?.lat || !value?.lng) return
    const first = !marker.current
    place(value.lat, value.lng)
    if (first) map.current.setView([value.lat, value.lng], 15)
  }, [value?.lat, value?.lng])
  return <div ref={box} className={`relative z-0 w-full cursor-crosshair overflow-hidden rounded-2xl bg-muted ${className}`} />
}
