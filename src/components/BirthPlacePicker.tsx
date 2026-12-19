import { useEffect, useRef, useState } from 'react';
import { MapPin, LocateFixed, CheckCircle2, Loader2 } from 'lucide-react';
import { ApiClient, type ResolvedGeoMatch } from '../services/ApiClient';

export interface ResolvedBirthLocation {
  birthPlace: string;
  latitude: number;
  longitude: number;
  timezoneOffset: number;
  resolvedLabel?: string;
}

interface BirthPlacePickerProps {
  value: ResolvedBirthLocation;
  birthDate?: string;
  disabled?: boolean;
  onChange: (next: ResolvedBirthLocation) => void;
}

const QUICK_CITIES = [
  'Jaipur, India',
  'New Delhi, India',
  'Mumbai, India',
  'Bengaluru, India',
  'Ahmedabad, India',
  'Hyderabad, India',
  'London, United Kingdom',
  'New York, United States',
];

export function BirthPlacePicker({
  value,
  birthDate,
  disabled = false,
  onChange,
}: BirthPlacePickerProps) {
  const [queryText, setQueryText] = useState(value.birthPlace || '');
  const [suggestions, setSuggestions] = useState<ResolvedGeoMatch[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);
  const [resolvedStatus, setResolvedStatus] = useState<string>(
    value.resolvedLabel || (value.birthPlace ? `Location verified: ${value.birthPlace}` : '')
  );
  const [geoError, setGeoError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQueryText(value.birthPlace || '');
  }, [value.birthPlace]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const lookupPlace = async (placeText: string, applyPrimaryIfMatch: boolean) => {
    const trimmed = placeText.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }
    setResolving(true);
    setGeoError(null);
    try {
      const result = await ApiClient.resolveBirthPlace(trimmed, birthDate);
      setSuggestions(result.matches || []);
      if (applyPrimaryIfMatch && result.primary) {
        onChange({
          birthPlace: result.primary.placeLabel,
          latitude: result.primary.latitude,
          longitude: result.primary.longitude,
          timezoneOffset: result.primary.timezoneOffset,
          resolvedLabel: `Location verified: ${result.primary.placeLabel} (${result.primary.timezoneName})`,
        });
        setQueryText(result.primary.placeLabel);
        setResolvedStatus(`Location verified: ${result.primary.placeLabel}`);
        setShowDropdown(false);
      } else if (result.matches.length > 0) {
        setShowDropdown(true);
      }
    } catch {
      // Keep user's typed city even if offline lookup temporarily fails
    } finally {
      setResolving(false);
    }
  };

  const handleSelectSuggestion = (match: ResolvedGeoMatch) => {
    setQueryText(match.placeLabel);
    setShowDropdown(false);
    setGeoError(null);
    setResolvedStatus(`Location verified: ${match.placeLabel}`);
    onChange({
      birthPlace: match.placeLabel,
      latitude: match.latitude,
      longitude: match.longitude,
      timezoneOffset: match.timezoneOffset,
      resolvedLabel: `Location verified: ${match.placeLabel}`,
    });
  };

  const handleAutoDetectLocation = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser location detection is unavailable. Type your birth city instead.');
      return;
    }
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const resolved = await ApiClient.reverseBirthLocation(
            pos.coords.latitude,
            pos.coords.longitude,
            birthDate
          );
          handleSelectSuggestion(resolved);
        } catch (err) {
          setGeoError(
            err instanceof Error
              ? err.message
              : 'Could not determine city from current device location.'
          );
        } finally {
          setDetectingGps(false);
        }
      },
      () => {
        setDetectingGps(false);
        setGeoError('Location permission denied. Type your Place of Birth city name above.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-700">
          Place of Birth (Auto-Detected City &amp; Timezone)
        </label>
        <button
          type="button"
          disabled={disabled || detectingGps}
          onClick={handleAutoDetectLocation}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A5F] hover:underline disabled:opacity-50 whitespace-nowrap"
        >
          {detectingGps ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <LocateFixed className="w-3 h-3" />
          )}
          <span>{detectingGps ? 'Detecting...' : 'Auto-Detect Location'}</span>
        </button>
      </div>

      <div className="relative">
        <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          required
          disabled={disabled}
          value={queryText}
          onChange={(e) => {
            const next = e.target.value;
            setQueryText(next);
            setResolvedStatus('');
            onChange({
              ...value,
              birthPlace: next,
            });
          }}
          onFocus={() => {
            if (suggestions.length > 0) setShowDropdown(true);
          }}
          onBlur={() => {
            if (queryText.trim().length >= 2 && !resolvedStatus) {
              void lookupPlace(queryText, true);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && queryText.trim().length >= 2) {
              e.preventDefault();
              void lookupPlace(queryText, true);
            }
          }}
          placeholder="Type city & country (e.g. Jaipur, India)"
          className="w-full pl-9 pr-20 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1E3A5F] disabled:bg-slate-50"
        />
        <button
          type="button"
          disabled={disabled || resolving || queryText.trim().length < 2}
          onClick={() => void lookupPlace(queryText, false)}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 text-xs font-medium text-[#1E3A5F] bg-slate-100 hover:bg-slate-200 rounded border border-slate-200 disabled:opacity-50"
        >
          {resolving ? 'Finding...' : 'Find City'}
        </button>
      </div>

      {showDropdown && suggestions.length > 0 && (
        <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-md shadow-lg divide-y divide-slate-100 max-h-52 overflow-y-auto">
          {suggestions.map((m, idx) => (
            <button
              key={`${m.placeLabel}-${idx}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelectSuggestion(m);
              }}
              className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
            >
              <span className="font-medium text-slate-800">{m.placeLabel}</span>
              <span className="text-slate-500 shrink-0">{m.timezoneName}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_CITIES.slice(0, 4).map((city) => (
            <button
              key={city}
              type="button"
              disabled={disabled}
              onClick={() => void lookupPlace(city, true)}
              className="text-[11px] px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              {city.split(',')[0]}
            </button>
          ))}
        </div>

        {resolvedStatus && (
          <div className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span>{resolvedStatus}</span>
          </div>
        )}
      </div>

      {geoError && <p className="text-xs text-red-600">{geoError}</p>}
    </div>
  );
}
