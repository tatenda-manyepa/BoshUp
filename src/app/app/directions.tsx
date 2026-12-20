import { appleMapsLink, googleMapsLink, type JobPlace } from "@/lib/directions";

/** "Directions": Google Maps or Apple Maps, with the job's address as the destination. */
export function Directions({ place, className = "" }: { place: JobPlace; className?: string }) {
  const google = googleMapsLink(place);
  const apple = appleMapsLink(place);
  if (!google || !apple) return null;
  return (
    <details className={`group relative ${className}`}>
      <summary className="btn-secondary cursor-pointer list-none px-3 py-1.5 text-xs [&::-webkit-details-marker]:hidden">Directions</summary>
      <div className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-line bg-white text-sm shadow-lg">
        <a className="block px-3 py-2 hover:bg-brand-50" href={google} target="_blank" rel="noopener noreferrer">Google Maps</a>
        <a className="block border-t border-line px-3 py-2 hover:bg-brand-50" href={apple} target="_blank" rel="noopener noreferrer">Apple Maps</a>
      </div>
    </details>
  );
}
