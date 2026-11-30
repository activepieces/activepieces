import { isRecord } from './client';

export type DeviceInput = {
  asset_id: string;
  vendor: string;
  product: string;
  version: string;
};

export type Finding = {
  cve_id: string;
  applicability: string | null;
  reason: string | null;
  severity: string | null;
  cvss_score: number | null;
  epss_score: number | null;
  known_exploited: boolean;
  fix_action: string | null;
  fix_source: string | null;
  fix_document: string | null;
  vendor_advisories: string[];
  breachspider_url: string | null;
};

export type DeviceSummary = {
  asset_id: string;
  assessment: 'affected' | 'needs_review' | 'no_confirmed_cves';
  assessment_note: string;
  resolution_status: string;
  matched_vendor: string | null;
  matched_product: string | null;
  confidence: string | null;
  confirmed_cves: number;
  known_exploited_cves: number;
  total_cves: number;
  cves: Finding[];
  warnings: { code: string; message: string }[];
  result_hash: string | null;
  status_hash: string | null;
};

const CONFIRMED = 'CONFIRMED_AFFECTED';

/**
 * Turns one device result of POST /api/v1/assets/correlate-cves into flat, flow-friendly fields. A result that is
 * unresolved or marked for review is reported as `needs_review`; zero confirmed CVEs is never called secure.
 */
export function summarizeDevice(raw: unknown): DeviceSummary {
  const r = isRecord(raw) ? raw : {};
  const resolution = isRecord(r['resolution']) ? r['resolution'] : {};
  const status = text(resolution['status']) ?? 'unresolved';
  const cves = (Array.isArray(r['cves']) ? r['cves'] : [])
    .filter(isRecord)
    .map(toFinding);
  const page = isRecord(r['cves_page']) ? r['cves_page'] : {};
  const confirmed = cves.filter((c) => c.applicability === CONFIRMED);
  const needsReview = status !== 'resolved' || r['needs_review'] === true;
  const assessment: DeviceSummary['assessment'] = needsReview
    ? 'needs_review'
    : confirmed.length > 0
    ? 'affected'
    : 'no_confirmed_cves';
  return {
    asset_id: text(r['asset_id']) ?? '',
    assessment,
    assessment_note: NOTES[assessment],
    resolution_status: status,
    matched_vendor: nameOf(resolution['vendor']),
    matched_product: nameOf(resolution['product']),
    confidence: text(resolution['confidence_band']),
    confirmed_cves: confirmed.length,
    known_exploited_cves: confirmed.filter((c) => c.known_exploited).length,
    total_cves: typeof page['total'] === 'number' ? page['total'] : cves.length,
    cves,
    warnings: (Array.isArray(r['warnings']) ? r['warnings'] : [])
      .filter(isRecord)
      .map((w) => ({
        code: text(w['code']) ?? '',
        message: text(w['message']) ?? '',
      })),
    result_hash: text(r['result_hash']),
    status_hash: text(r['status_hash']),
  };
}

const NOTES: Record<DeviceSummary['assessment'], string> = {
  affected:
    'At least one CVE is confirmed for this exact version. Each finding gives its source and the fix.',
  needs_review:
    'The device could not be checked completely (product not resolved, matched only as a family, or the version could not be compared). This is not a clean result.',
  no_confirmed_cves:
    'No CVE is confirmed for this version in the sources BreachSpider holds. This is not a statement that the device is secure.',
};

function toFinding(c: Record<string, unknown>): Finding {
  const scoring = isRecord(c['scoring']) ? c['scoring'] : {};
  const cvss = isRecord(scoring['cvss']) ? scoring['cvss'] : {};
  const epss = isRecord(scoring['epss']) ? scoring['epss'] : {};
  const exploitation = isRecord(c['exploitation']) ? c['exploitation'] : {};
  const fix = isRecord(c['fix']) ? c['fix'] : {};
  const refs = isRecord(c['references']) ? c['references'] : {};
  const advisories = (
    Array.isArray(refs['vendor_advisories']) ? refs['vendor_advisories'] : []
  )
    .filter(isRecord)
    .map((a) => text(a['url']))
    .filter((u): u is string => u !== null);
  return {
    cve_id: text(c['cve_id']) ?? '',
    applicability: text(c['applicability']),
    reason: text(c['applicability_reason']) ?? text(c['priority_reason']),
    severity: text(cvss['severity']),
    cvss_score: typeof cvss['score'] === 'number' ? cvss['score'] : null,
    epss_score: typeof epss['score'] === 'number' ? epss['score'] : null,
    known_exploited: exploitation['kev_flagged'] === true,
    fix_action: text(fix['action']),
    fix_source: text(fix['source']),
    fix_document: text(fix['document']),
    vendor_advisories: advisories,
    breachspider_url: text(refs['breachspider_url']),
  };
}

function nameOf(value: unknown): string | null {
  return isRecord(value) ? text(value['name']) : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}
