'use client';

import MapExplorer from '@/components/MapExplorer';
import GymBrowse from '@/components/GymBrowse';

export default function MapPage() {
  return (
    <>
      <div className="map-page">
        <MapExplorer />
      </div>
      {/* telefon: pretraga, slajder i sve teretane ispod mape (dugme „Teretane” vodi ovde) */}
      <GymBrowse />
    </>
  );
}
