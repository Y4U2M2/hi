import { Search, Loader2, MapPin } from 'lucide-react';
import { useState } from 'react';
import { geocodeCity, type WeatherLocation } from '@/simulation/realWeather';
import { showToast } from '@/components/Toast';

/** Shared real-weather location picker: current city, search, and live-data badge. */
export function WeatherLocationPicker({
  location,
  onChange,
  isReal,
}: {
  location: WeatherLocation;
  onChange: (loc: WeatherLocation) => void;
  isReal: boolean;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WeatherLocation[]>([]);
  const [searching, setSearching] = useState(false);

  const handleSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setResults([]);
    try {
      const found = await geocodeCity(q);
      setResults(found);
      if (found.length === 0) showToast(`No matches for "${q}"`, 'warning');
    } catch {
      showToast('Location search failed. Check your connection.', 'error');
    } finally {
      setSearching(false);
    }
  };

  const handlePick = (loc: WeatherLocation) => {
    onChange(loc);
    setResults([]);
    setQuery('');
    showToast(`Weather location set to ${loc.name}`, 'success');
  };

  return (
    <div className="glass-card p-5">
      <div className="flex items-center gap-2 mb-4">
        <MapPin className="w-4 h-4 text-emerald-400" />
        <h3 className="text-sm font-medium text-white/90">Real Weather Location</h3>
        <span className={`text-xs px-2 py-0.5 rounded-full border ${
          isReal
            ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-300'
            : 'bg-amber-500/10 border-amber-400/25 text-amber-300'
        }`}>
          {isReal ? 'Real data · Open-Meteo' : 'Simulated fallback'}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <div className="text-sm text-white/80">
          {location.name}
          {location.admin1 ? `, ${location.admin1}` : ''}
          {location.country ? <span className="text-white/45"> · {location.country}</span> : null}
        </div>
        <div className="flex items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
            placeholder="Search a city…"
            className="w-44 bg-white/[0.05] border border-white/[0.1] rounded-lg px-3 py-1.5 text-sm text-white/85 placeholder:text-white/35 focus:outline-none focus:border-violet-400/60"
          />
          <button
            onClick={handleSearch}
            disabled={searching || !query.trim()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/15 border border-violet-400/30 text-violet-200 text-sm hover:bg-violet-500/25 transition-all disabled:opacity-40"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Find
          </button>
        </div>
      </div>
      {results.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {results.map((loc, i) => (
            <button
              key={`${loc.latitude}-${loc.longitude}-${i}`}
              onClick={() => handlePick(loc)}
              className="w-full text-left flex items-center gap-2 rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-sm text-white/80 hover:bg-white/[0.07] hover:border-violet-400/30 transition-all"
            >
              <MapPin className="w-3.5 h-3.5 text-white/45 shrink-0" />
              <span>{loc.name}{loc.admin1 ? `, ${loc.admin1}` : ''}</span>
              {loc.country ? <span className="text-white/45"> · {loc.country}</span> : null}
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-white/45 mt-3">
        Weather for this location (real cloud cover and temperature from Open-Meteo) drives solar generation,
        the weather page and MPC forecasts. Falls back to simulated weather when offline.
      </p>
    </div>
  );
}
