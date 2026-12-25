"use client";

import React, { useState, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MapPin, Navigation, Play, Trash2, Upload, FileText, CheckCircle2, Loader2, List, Download, Plus } from "lucide-react";
import Link from "next/link";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import Papa from "papaparse";

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || "";

type Stop = { id: string; address: string; lng: number; lat: number };

export default function LogisticsDashboard({ user }: { user: any }) {
  const [stops, setStops] = useState<Stop[]>([]);
  const [newStop, setNewStop] = useState("");
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [optimizedRoute, setOptimizedRoute] = useState<any>(null);
  const mapContainer = useRef<any>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const markers = useRef<mapboxgl.Marker[]>([]);
  const supabase = createClient();

  useEffect(() => {
    if (!user || map.current || !mapContainer.current) return; // initialize map only once, after the container exists
    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: "mapbox://styles/mapbox/dark-v11",
      center: [-74.006, 40.7128], // Default NYC
      zoom: 12,
    });

    map.current.on("load", () => {
        // Add source for route line
        map.current?.addSource("route", {
            type: "geojson",
            data: {
                type: "Feature",
                properties: {},
                geometry: {
                    type: "LineString",
                    coordinates: []
                }
            }
        });

        map.current?.addLayer({
            id: "route",
            type: "line",
            source: "route",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": "#3b82f6", "line-width": 4, "line-opacity": 0.75 }
        });
    });
  }, [user]);

  async function geocodeAddress(address: string): Promise<[number, number] | null> {
    if (!mapboxgl.accessToken) {
      alert("Mapbox token is missing. Set NEXT_PUBLIC_MAPBOX_TOKEN in .env.local.");
      return null;
    }
    const res = await fetch(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(address)}.json?access_token=${mapboxgl.accessToken}&limit=1`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const center = data.features?.[0]?.center;
    return center ? [center[0], center[1]] : null;
  }

  // Adds a marker + fits the map and returns the new list of stops.
  const withStop = (address: string, center: [number, number], existing: Stop[]): Stop[] => {
    const stop: Stop = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      address,
      lng: center[0],
      lat: center[1],
    };
    if (map.current) {
      const marker = new mapboxgl.Marker({ color: "#3b82f6" })
          .setLngLat(center)
          .setPopup(new mapboxgl.Popup().setText(address))
          .addTo(map.current);
      markers.current.push(marker);
    }
    const next = [...existing, stop];
    if (map.current) {
      const bounds = new mapboxgl.LngLatBounds();
      next.forEach(s => bounds.extend([s.lng, s.lat]));
      map.current.fitBounds(bounds, { padding: 50 });
    }
    return next;
  };

  const addStop = async () => {
    if (!newStop.trim()) return;
    setIsGeocoding(true);
    try {
      const center = await geocodeAddress(newStop.trim());
      if (!center) {
        alert(`Could not find "${newStop}". Try a more complete address.`);
        return;
      }
      setStops(prev => withStop(newStop.trim(), center, prev));
      setNewStop("");
    } catch (err) {
      console.error("Geocoding failed", err);
      alert("Geocoding failed. Check your connection and Mapbox token.");
    } finally {
      setIsGeocoding(false);
    }
  };

  const clearStops = () => {
    setStops([]);
    markers.current.forEach(m => m.remove());
    markers.current = [];
    setOptimizedRoute(null);
    if (map.current?.getSource("route")) {
        (map.current.getSource("route") as mapboxgl.GeoJSONSource).setData({
            type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] }
        });
    }
  };

  const optimizeRoute = async () => {
    if (stops.length < 2) return;
    setIsOptimizing(true);
    
    // Call Mapbox Optimization API
    const coords = stops.map(s => `${s.lng},${s.lat}`).join(";");
    try {
        const res = await fetch(`https://api.mapbox.com/optimized-trips/v1/mapbox/driving/${coords}?access_token=${mapboxgl.accessToken}&geometries=geojson&overview=full`);
        const data = await res.json();
        
        if (!res.ok || data.code !== "Ok" || !data.trips?.[0]) {
          alert(data.message || "Route optimization failed. Check your Mapbox token and try again.");
          return;
        }

        const trip = data.trips[0];
        setOptimizedRoute(trip);

        // Update line on map
        if (map.current?.getSource("route")) {
            (map.current.getSource("route") as mapboxgl.GeoJSONSource).setData(trip.geometry);
        }

        // Re-order stops in list based on optimized sequence
        if (Array.isArray(data.waypoints)) {
          const newOrder = [...data.waypoints].sort((a: any, b: any) => a.waypoint_index - b.waypoint_index);
          const orderedStops = newOrder.map((w: any) => stops[w.location_index]).filter(Boolean);
          if (orderedStops.length === stops.length) setStops(orderedStops);
        }
    } catch (err) {
        console.error("Optimization failed", err);
        alert("Route optimization failed. Check your connection.");
    } finally {
        setIsOptimizing(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const field = results.meta.fields?.[0];
        if (!field) {
          alert("The CSV has no columns.");
          return;
        }
        const MAX_BULK_STOPS = 25;
        const addresses = results.data
          .map((row: any) => String(row[field] || "").trim())
          .filter(Boolean)
          .slice(0, MAX_BULK_STOPS);

        if (addresses.length === 0) {
          alert("No addresses found in the CSV's first column.");
          return;
        }

        setIsGeocoding(true);
        let nextStops = [...stops];
        let added = 0;
        try {
          for (const address of addresses) {
            const center = await geocodeAddress(address);
            if (center) {
              nextStops = withStop(address, center, nextStops);
              setStops(nextStops);
              added++;
            }
          }
          if (added < addresses.length) {
            alert(`Added ${added} of ${addresses.length} addresses. Some addresses could not be geocoded.`);
          }
        } finally {
          setIsGeocoding(false);
          e.target.value = "";
        }
      },
    });
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.href = "/login";
  };

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center w-full flex-1 px-20 text-center py-20">
        <h1 className="text-4xl font-bold mb-4">FOUNDRY LOGISTICS</h1>
        <p className="mb-6">Log in to optimize your delivery network.</p>
        <Button asChild><Link href="/login">Log In</Link></Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background">
      <header className="h-16 border-b flex items-center justify-between px-6 shrink-0 bg-white z-10">
        <div className="flex items-center gap-3">
          <Navigation className="h-6 w-6 text-primary" />
          <h1 className="text-xl font-bold italic tracking-tighter">FOUNDRY LOGISTICS</h1>
        </div>
        <div className="flex items-center gap-4">
            <span className="text-xs font-medium text-muted-foreground">{user.email}</span>
            <Button variant="outline" size="sm" onClick={handleLogout}>Logout</Button>
        </div>
      </header>

      <main className="flex-1 flex overflow-hidden">
        {/* Left Sidebar: Controls */}
        <div className="w-96 border-r flex flex-col bg-muted/5 p-6 space-y-6 overflow-y-auto shrink-0">
            <Card>
                <CardHeader className="pb-4">
                    <CardTitle className="text-sm">Manage Stops</CardTitle>
                    <CardDescription>Add delivery addresses manually or via CSV.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="address">New Address</Label>
                        <div className="flex gap-2">
                            <Input id="address" placeholder="e.g. 123 Main St" value={newStop} onChange={(e) => setNewStop(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addStop()} />
                            <Button size="icon" onClick={addStop} disabled={isGeocoding}>
                              {isGeocoding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                            </Button>
                        </div>
                    </div>
                    <div className="relative">
                        <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
                        <div className="relative flex justify-center text-xs uppercase"><span className="bg-background px-2 text-muted-foreground font-bold">OR</span></div>
                    </div>
                    <label className="flex items-center justify-center w-full h-12 border-2 border-dashed rounded-lg cursor-pointer hover:bg-muted/50 transition-colors">
                        <Upload className="h-4 w-4 text-muted-foreground mr-2" />
                        <span className="text-xs font-bold text-muted-foreground">Upload CSV</span>
                        <input type="file" accept=".csv" className="hidden" onChange={handleFileUpload} disabled={isGeocoding} />
                    </label>
                </CardContent>
            </Card>

            <div className="flex-1 space-y-2">
                <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Active Route ({stops.length} stops)</h3>
                    <Button variant="ghost" size="sm" onClick={clearStops} className="h-6 text-[10px] uppercase font-bold text-destructive">Clear All</Button>
                </div>
                <div className="space-y-2">
                    {stops.map((stop, i) => (
                        <div key={stop.id} className="flex items-center gap-3 p-3 bg-white border rounded-lg text-sm group">
                            <div className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-bold shrink-0">
                                {i + 1}
                            </div>
                            <span className="truncate flex-1">{stop.address}</span>
                            <MapPin className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                    ))}
                </div>
            </div>

            <div className="pt-4 border-t space-y-4">
                {optimizedRoute && (
                    <div className="p-4 bg-green-50 rounded-lg border border-green-100 space-y-1">
                        <p className="text-[10px] font-bold text-green-600 uppercase">Optimization Stats</p>
                        <p className="text-sm font-bold">Distance: {(optimizedRoute.distance / 1609.34).toFixed(1)} miles</p>
                        <p className="text-sm font-bold">Time: {(optimizedRoute.duration / 60).toFixed(0)} mins</p>
                    </div>
                )}
                <Button className="w-full h-12 text-lg font-bold italic" disabled={stops.length < 2 || isOptimizing} onClick={optimizeRoute}>
                    {isOptimizing ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Play className="mr-2 h-5 w-5" />}
                    {isOptimizing ? "Optimizing..." : "Calculate Best Path"}
                </Button>
            </div>
        </div>

        {/* Right: The Map */}
        <div ref={mapContainer} className="flex-1 bg-muted relative">
            <div className="absolute top-4 right-4 z-10 flex flex-col gap-2">
                <Button variant="secondary" size="sm" className="shadow-md bg-white/90 backdrop-blur-sm" disabled>
                    <Navigation className="mr-2 h-4 w-4" /> Real-time Sync
                </Button>
            </div>
        </div>
      </main>
    </div>
  );
}
