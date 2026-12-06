import { DataSourceRecord } from '../types/career';

export const CAREER_DATA_SOURCES: DataSourceRecord[] = [
  {
    sourceId: 'ncs-india',
    sourceName: 'National Career Service (NCS), Ministry of Labour & Employment, India',
    sourceUrl: 'https://www.ncs.gov.in/',
    sourceType: 'National Portal (India)',
    licenseInformation:
      'Public Government of India career guidance portal (National Classification of Occupations - NCO 2015 framework). Used strictly for publicly accessible occupational guidance and Indian skill ecosystem attribution without unauthorized scraping.',
    datasetVersion: 'NCO-2015 / NCS Portal Reference (2026)',
    importStatus: 'curated_active',
    apiNotes:
      'NCS does not offer an unrestricted public JSON API. Indian occupational context, NCO mappings, and public training ecosystem references (Skill India, NPTEL, SWAYAM) are curated and attributed directly to NCS.',
    lastVerifiedAt: '2026-11-28',
  },
  {
    sourceId: 'esco-eu',
    sourceName: 'ESCO — European Skills, Competences, Qualifications and Occupations',
    sourceUrl: 'https://esco.ec.europa.eu/',
    sourceType: 'European Classification & REST API',
    licenseInformation:
      'European Commission ESCO classification (v1.2). Reuse authorized under European Commission reuse policy with source attribution.',
    datasetVersion: 'ESCO v1.2.0',
    importStatus: 'live_api_ready',
    apiNotes:
      'Integrated with a live read-only REST API adapter (https://ec.europa.eu/esco/api) for real-time occupation and skill lookups, backed by curated ESCO v1.2 records in Firestore for offline resilience.',
    lastVerifiedAt: '2026-11-28',
  },
  {
    sourceId: 'onet-us',
    sourceName: 'O*NET — Occupational Information Network',
    sourceUrl: 'https://www.onetonline.org/',
    sourceType: 'US Occupational Database & API',
    licenseInformation:
      'Sponsored by the U.S. Department of Labor/Employment and Training Administration (USDOL/ETA). Licensed under Creative Commons Attribution 4.0 International (CC BY 4.0).',
    datasetVersion: 'O*NET 29.1 Database Reference',
    importStatus: 'credentials_optional',
    apiNotes:
      'Includes a server-side O*NET Web Services API adapter (requires optional ONET_API_USERNAME & ONET_API_PASSWORD environment variables). Curated O*NET-SOC occupational tasks, technology skills, and Job Zones are normalized directly in CareerPilot AI.',
    lastVerifiedAt: '2026-11-28',
  },
];
