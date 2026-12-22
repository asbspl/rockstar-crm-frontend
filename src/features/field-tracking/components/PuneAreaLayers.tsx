
import React, { useEffect } from "react";
import { useGoogleMap } from "@react-google-maps/api";

interface PuneAreaLayersProps {
  mapData: object | null | undefined;
}

const ZONE_COLORS: Record<number, string> = {
  1: "#F8A8B8",
  2: "#FFC58F",
  3: "#FFE080",
  4: "#A9D9A5",
  5: "#91D5D1",
  6: "#9CBDF0",
  7: "#C7A5E8",
};

const PuneAreaLayers: React.FC<PuneAreaLayersProps> = ({
  mapData,
}) => {
  const map = useGoogleMap();

  useEffect(() => {
    if (!map || !mapData) return;

    const root = mapData as any;

    const features =
      root.type === "FeatureCollection"
        ? root.features
        : root.type === "Feature"
          ? [root]
          : [];

    if (!Array.isArray(features)) return;

    const polygons: google.maps.Polygon[] = [];
    const labels: google.maps.Marker[] = [];

    const zoneBounds = new Map<
      number,
      google.maps.LatLngBounds
    >();

    const zoneNames = new Map<number, string>();

    features.forEach((feature: any) => {
      const properties = feature.properties ?? {};

      const zoneNo = Number(properties.zone_no);
      const zoneName = String(
        properties.zone_name ?? `Zone ${zoneNo}`
      );

      if (!ZONE_COLORS[zoneNo]) return;

      const geometry = feature.geometry;
      if (!geometry) return;

      let bounds = zoneBounds.get(zoneNo);

      if (!bounds) {
        bounds = new google.maps.LatLngBounds();
        zoneBounds.set(zoneNo, bounds);
        zoneNames.set(zoneNo, zoneName);
      }

      const groups =
        geometry.type === "Polygon"
          ? [geometry.coordinates]
          : geometry.type === "MultiPolygon"
            ? geometry.coordinates
            : [];

      groups.forEach((rings: any[]) => {
        if (!rings?.length) return;

        const paths = rings.map((ring: number[][]) =>
          ring.map(([lng, lat]) => {
            const point = {
              lat: Number(lat),
              lng: Number(lng),
            };

            bounds!.extend(point);
            return point;
          })
        );

        if (!paths[0] || paths[0].length < 3) return;

        const polygon = new google.maps.Polygon({
          map,
          paths,
          fillColor: ZONE_COLORS[zoneNo],
          fillOpacity: 0.35,
          strokeColor: ZONE_COLORS[zoneNo],
          strokeOpacity: 1,
          strokeWeight: 2,
          clickable: false,
          zIndex: 20,
        });

        polygons.push(polygon);
      });
    });

    zoneBounds.forEach((bounds, zoneNo) => {
      if (bounds.isEmpty()) return;

      const marker = new google.maps.Marker({
        map,
        position: bounds.getCenter(),
        clickable: false,
        zIndex: 1000,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 0,
        },
        label: {
          text: `ZONE ${zoneNo} - ${zoneNames.get(zoneNo)}`,
          color: "#263238",
          fontSize: "12px",
          fontWeight: "bold",
        },
      });

      labels.push(marker);
    });

    console.log("Pune polygons loaded:", polygons.length);
    console.log("Pune zones:", [...zoneBounds.keys()]);

    return () => {
      polygons.forEach((p) => p.setMap(null));
      labels.forEach((m) => m.setMap(null));
    };
  }, [map, mapData]);

  return null;
};

export default PuneAreaLayers;
