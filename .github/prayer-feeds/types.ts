export type FeedDayClocks = {
  fajr: string;
  sunrise: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
  dhuha?: string;
  dhuhaEnd?: string;
};

export type PrayerYearFeed = {
  schemaVersion: 1;
  placeId: string;
  sourceId: string;
  authority: string;
  timezone: string;
  year: number;
  latitude: number;
  longitude: number;
  generatedAt: string;
  days: Record<string, FeedDayClocks>;
};

export type PlaceBuildSpec = {
  placeId: string;
  sourceId: string;
  authority: string;
  timezone: string;
  latitude: number;
  longitude: number;
  adapter:
    | 'assolat'
    | 'muftyat-kz'
    | 'cdum-html'
    | 'dumrt-xlsx'
    | 'kbr-html-year'
    | 'kbr-pdf'
    | 'vladikavkaz-ocr';
  /** Adapter-specific params */
  params: Record<string, string | number>;
};
