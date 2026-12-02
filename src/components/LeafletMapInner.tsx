'use client';

import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { formatDistanceKm } from '@/lib/location';
import type { TripWithDriver } from '@/lib/types';

export interface LocationMapProps {
  mode: 'picker' | 'route' | 'feed';
  heightClass?: string;
  pickup?: { lat: number; lng: number; label?: string } | null;
  destination?: { lat: number; lng: number; label?: string } | null;
  userLocation?: { lat: number; lng: number } | null;
  trips?: TripWithDriver[];
  onPick?: (lat: number, lng: number) => void;
}

function makeDotIcon(color: string, label?: string) {
  const ring = color === '#2563EB' ? 'box-shadow: 0 0 0 5px rgba(37,99,235,0.22);' : 'box-shadow: 0 2px 6px rgba(0,0,0,0.35);';
  const html = `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
      <div style="width:16px;height:16px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;${ring}"></div>
      ${
        label
          ? `<span style="margin-top:3px;padding:1px 6px;border-radius:9999px;background:rgba(255,255,255,0.95);color:#18181b;font-size:10px;font-weight:700;white-space:nowrap;border:1px solid rgba(0,0,0,0.12);box-shadow:0 1px 2px rgba(0,0,0,0.12);">${label}</span>`
          : ''
      }
    </div>
  `;
  return L.divIcon({
    className: 'liftshare-pin-reset',
    html,
    iconSize: [20, 20],
    iconAnchor: [0, 0],
  });
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function LeafletMapInner({
  mode,
  heightClass = 'h-60',
  pickup,
  destination,
  userLocation,
  trips = [],
  onPick,
}: LocationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = pickup
      ? [pickup.lat, pickup.lng]
      : [-33.8034, 20.003];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: mode === 'picker' ? 14 : 11,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    if (mode === 'picker') {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onPickRef.current?.(e.latlng.lat, e.latlng.lng);
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: [number, number][] = [];

    if (userLocation) {
      boundsPoints.push([userLocation.lat, userLocation.lng]);
      L.marker([userLocation.lat, userLocation.lng], {
        icon: makeDotIcon('#2563EB', 'You'),
      })
        .bindPopup('<strong>Your current GPS location</strong>')
        .addTo(group);
    }

    if (mode === 'feed') {
      for (const trip of trips) {
        if (trip.pickupLat === null || trip.pickupLng === null) continue;
        boundsPoints.push([trip.pickupLat, trip.pickupLng]);

        const priceLabel =
          trip.pricingMode === 'fixed' && trip.priceOneWay
            ? `R${trip.priceOneWay}`
            : 'Negotiable';
        const distBadge =
          typeof trip.distanceKm === 'number'
            ? `<div style="color:#0F5132;font-weight:600;margin-top:2px;">${escapeHtml(formatDistanceKm(trip.distanceKm))}</div>`
            : '';

        const popupHtml = `
          <div style="font-size:12px;line-height:1.4;min-width:170px;">
            <div style="font-weight:700;color:#18181b;">${escapeHtml(trip.origin)} → ${escapeHtml(trip.destination)}</div>
            <div style="color:#52525b;">${escapeHtml(trip.departureTime)}${trip.isReturn && trip.returnTime ? ` · Return ${escapeHtml(trip.returnTime)}` : ''}</div>
            <div style="margin-top:2px;"><strong>${priceLabel}</strong> · ${trip.seatsAvailable} seat(s) left</div>
            <div style="color:#71717a;font-size:11px;margin-top:2px;">${escapeHtml(trip.pickupPoint)}</div>
            ${distBadge}
            <a href="/trips/${escapeHtml(trip.id)}" style="display:inline-block;margin-top:6px;padding:4px 10px;border-radius:8px;background:#0F5132;color:#fff;font-weight:600;text-decoration:none;font-size:11px;">View Lift →</a>
          </div>
        `;

        L.marker([trip.pickupLat, trip.pickupLng], {
          icon: makeDotIcon('#0F5132', `${trip.departureTime} ${trip.origin}`),
        })
          .bindPopup(popupHtml)
          .addTo(group);
      }
    } else {
      if (pickup) {
        boundsPoints.push([pickup.lat, pickup.lng]);
        const marker = L.marker([pickup.lat, pickup.lng], {
          draggable: mode === 'picker',
          icon: makeDotIcon('#0F5132', pickup.label || 'Pickup'),
        }).addTo(group);

        if (mode === 'picker') {
          marker.on('dragend', () => {
            const pos = marker.getLatLng();
            onPickRef.current?.(pos.lat, pos.lng);
          });
          marker.bindPopup('Drag pin or tap map to move pickup spot');
        } else {
          marker.bindPopup(`<strong>Pickup:</strong> ${escapeHtml(pickup.label || 'Origin')}`);
        }
      }

      if (destination) {
        boundsPoints.push([destination.lat, destination.lng]);
        L.marker([destination.lat, destination.lng], {
          icon: makeDotIcon('#D97706', destination.label || 'Destination'),
        })
          .bindPopup(`<strong>Destination:</strong> ${escapeHtml(destination.label || 'Drop-off')}`)
          .addTo(group);
      }

      if (pickup && destination) {
        L.polyline(
          [
            [pickup.lat, pickup.lng],
            [destination.lat, destination.lng],
          ],
          {
            color: '#0F5132',
            weight: 3,
            dashArray: '6 6',
            opacity: 0.75,
          }
        ).addTo(group);
      }
    }

    if (mode === 'picker' && pickup) {
      map.setView([pickup.lat, pickup.lng], Math.max(map.getZoom(), 14), {
        animate: true,
      });
    } else if (boundsPoints.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 14 });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 13);
    }
  }, [mode, pickup, destination, userLocation, trips]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-xl overflow-hidden border border-zinc-200 bg-zinc-100`}
    />
  );
}
