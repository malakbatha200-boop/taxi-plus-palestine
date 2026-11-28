import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { AlertTriangle, Crosshair, MapPin, Navigation } from 'lucide-react';
import { GeoPointSelection } from '../types/domain';
import { regionRepository } from '../repositories/regionRepository';

interface PalestineMapProps {
  origin: GeoPointSelection | null;
  destination: GeoPointSelection | null;
  routeCoordinates?: [number, number][];
  driverPosition?: { lat: number; lng: number; updatedAtLabel?: string } | null;
  selectionMode?: 'origin' | 'destination' | null;
  onSelectPoint?: (mode: 'origin' | 'destination', point: GeoPointSelection) => void;
  heightClass?: string;
}

const PALESTINE_CENTER: [number, number] = [31.9466, 35.2297];

function createPinIcon(label: string, bgHex: string, borderHex: string, textHex = '#ffffff') {
  return L.divIcon({
    className: 'custom-taxi-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9999px;background:${bgHex};color:${textHex};font-family:Cairo,sans-serif;font-weight:700;font-size:12px;border:2px solid ${borderHex};box-shadow:0 3px 10px rgba(11,29,58,0.34);">${label}</div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

export const PalestineMap: React.FC<PalestineMapProps> = ({
  origin,
  destination,
  routeCoordinates = [],
  driverPosition = null,
  selectionMode = null,
  onSelectPoint,
  heightClass = 'h-[360px] lg:h-[460px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<{
    originMarker?: L.Marker;
    destMarker?: L.Marker;
    driverMarker?: L.Marker;
    routeLine?: L.Polyline;
  }>({});

  const selectionModeRef = useRef(selectionMode);
  selectionModeRef.current = selectionMode;
  const onSelectPointRef = useRef(onSelectPoint);
  onSelectPointRef.current = onSelectPoint;

  const [tileError, setTileError] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [reverseLoading, setReverseLoading] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: PALESTINE_CENTER,
      zoom: 9,
      zoomControl: true,
    });

    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    });

    let tileErrorCount = 0;
    tileLayer.on('tileerror', () => {
      tileErrorCount += 1;
      if (tileErrorCount >= 4) {
        setTileError(true);
      }
    });
    tileLayer.on('tileload', () => {
      if (tileError) setTileError(false);
    });

    tileLayer.addTo(map);

    map.on('click', async (e: L.LeafletMouseEvent) => {
      const mode = selectionModeRef.current;
      const handler = onSelectPointRef.current;
      if (!mode || !handler) return;

      const { lat, lng } = e.latlng;
      setReverseLoading(true);
      try {
        const res = await regionRepository.reverseGeocode(lat, lng);
        handler(mode, { name: res.name, lat: res.lat, lng: res.lng });
      } catch {
        handler(mode, {
          name: `موقع محدد (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
          lat,
          lng,
        });
      } finally {
        setReverseLoading(false);
      }
    });

    mapRef.current = map;
    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = {};
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Clear old markers & polyline
    if (layersRef.current.originMarker) {
      layersRef.current.originMarker.remove();
      layersRef.current.originMarker = undefined;
    }
    if (layersRef.current.destMarker) {
      layersRef.current.destMarker.remove();
      layersRef.current.destMarker = undefined;
    }
    if (layersRef.current.driverMarker) {
      layersRef.current.driverMarker.remove();
      layersRef.current.driverMarker = undefined;
    }
    if (layersRef.current.routeLine) {
      layersRef.current.routeLine.remove();
      layersRef.current.routeLine = undefined;
    }

    const boundsPoints: [number, number][] = [];

    if (origin) {
      const marker = L.marker([origin.lat, origin.lng], {
        icon: createPinIcon('أ', '#0B1D3A', '#D9B14E', '#FFFFFF'),
      })
        .addTo(map)
        .bindPopup(`<strong>نقطة الانطلاق:</strong><br/>${origin.name}`);
      layersRef.current.originMarker = marker;
      boundsPoints.push([origin.lat, origin.lng]);
    }

    if (destination) {
      const marker = L.marker([destination.lat, destination.lng], {
        icon: createPinIcon('ب', '#C59627', '#0B1D3A', '#0B1D3A'),
      })
        .addTo(map)
        .bindPopup(`<strong>الوجهة:</strong><br/>${destination.name}`);
      layersRef.current.destMarker = marker;
      boundsPoints.push([destination.lat, destination.lng]);
    }

    if (routeCoordinates.length > 1) {
      const polyline = L.polyline(routeCoordinates, {
        color: '#0B1D3A',
        weight: 4,
        opacity: 0.9,
      }).addTo(map);
      layersRef.current.routeLine = polyline;
    }

    if (driverPosition) {
      const marker = L.marker([driverPosition.lat, driverPosition.lng], {
        icon: createPinIcon('س', '#132C54', '#E5BE5C', '#E5BE5C'),
      })
        .addTo(map)
        .bindPopup(
          `<strong>موقع السائق المباشر</strong><br/>${driverPosition.updatedAtLabel || 'متصل'}`
        );
      layersRef.current.driverMarker = marker;
      boundsPoints.push([driverPosition.lat, driverPosition.lng]);
    }

    if (boundsPoints.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [38, 38], maxZoom: 14 });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 13);
    }
  }, [origin, destination, routeCoordinates, driverPosition]);

  const handleUseCurrentLocation = () => {
    if (!onSelectPoint) return;
    if (!('geolocation' in navigator)) {
      setGpsStatusMsg('متصفحك لا يدعم خدمة تحديد الموقع الجغرافي (GPS).');
      return;
    }
    setGpsLoading(true);
    setGpsStatusMsg(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        try {
          const res = await regionRepository.reverseGeocode(lat, lng);
          onSelectPoint('origin', { name: res.name, lat: res.lat, lng: res.lng });
          setGpsStatusMsg('تم تحديد موقعك الفعلي كنقطة انطلاق.');
        } catch {
          onSelectPoint('origin', {
            name: `موقعي الحالي (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
            lat,
            lng,
          });
          setGpsStatusMsg('تم التقاط إحداثيات موقعك بنجاح.');
        } finally {
          setGpsLoading(false);
        }
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatusMsg('تم رفض إذن الوصول إلى الموقع. يمكنك تحديد نقطة الانطلاق من القائمة أو بالنقر على الخريطة.');
        } else if (err.code === err.TIMEOUT) {
          setGpsStatusMsg('انتهت مهلة تحديد الموقع. تحقق من إشارة GPS أو اختر المنطقة يدويًا.');
        } else {
          setGpsStatusMsg('تعذر تحديد موقعك الفعلي حاليًا.');
        }
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 }
    );
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#0B1D3A]">
            <MapPin className="w-3.5 h-3.5 text-[#9A6F10]" />
            خريطة OpenStreetMap (فلسطين)
          </span>
          {selectionMode && (
            <span className="font-semibold text-[#8A6208]">
              {selectionMode === 'origin'
                ? 'انقر على الخريطة لتحديد نقطة الانطلاق'
                : 'انقر على الخريطة لتحديد الوجهة'}
            </span>
          )}
          {reverseLoading && <span className="text-slate-500">جاري قراءة اسم الموقع...</span>}
        </div>

        {onSelectPoint && (
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={gpsLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[#0B1D3A] bg-[#FBF6E8] border border-[#E5CF93] rounded-lg hover:bg-[#F5EBD0] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Crosshair className="w-3.5 h-3.5 text-[#9A6F10]" />
            {gpsLoading ? 'جاري تحديد GPS...' : 'استخدام موقعي الفعلي'}
          </button>
        )}
      </div>

      {tileError && (
        <div className="flex items-center gap-2 p-2.5 text-xs text-[#734F09] bg-[#FBF6E8] border border-[#E5CF93] rounded-lg">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#9A6F10]" />
          <span>تعذر تحميل طبقات خريطة OpenStreetMap بسبب ضعف الإنترنت أو حظر المزود. يمكنك المتابعة باختيار المناطق من القائمة.</span>
        </div>
      )}

      {gpsStatusMsg && (
        <div className="flex items-center gap-2 p-2.5 text-xs text-[#0B1D3A] bg-[#EFF3FA] border border-[#D4DEEF] rounded-lg">
          <Navigation className="w-3.5 h-3.5 shrink-0 text-[#9A6F10]" />
          <span>{gpsStatusMsg}</span>
        </div>
      )}

      <div
        ref={containerRef}
        className={`w-full ${heightClass} rounded-xl border border-slate-200 overflow-hidden bg-[#EFF3FA]`}
      />
    </div>
  );
};
