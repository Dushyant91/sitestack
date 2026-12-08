/**
 * Comprehensive URL Normalization and Sensitive Parameter Sanitization Utility
 *
 * Guarantees zero leakage of authentication tokens, session identifiers, API keys,
 * secrets, and marketing/advertising tracking parameters across all lifecycle stages:
 * - Evidence collection & evaluation (evaluator.ts)
 * - Local storage persistence & legacy record hydration (history.ts)
 * - Single-scan and multi-scan JSON and CSV exports (export.ts)
 */

/**
 * Known sensitive, authentication, session, credential, and tracking query parameter keys.
 * All checks are performed case-insensitively against decoded parameter names.
 */
export const SENSITIVE_PARAM_NAMES: ReadonlySet<string> = new Set([
  // Authentication & Credentials
  'token',
  'access_token',
  'refreshtoken',
  'refresh_token',
  'id_token',
  'auth',
  'authorization',
  'key',
  'api_key',
  'apikey',
  'access_key',
  'secret_key',
  'private_key',
  'public_key',
  'secret',
  'password',
  'passwd',
  'pwd',
  'passcode',
  'pin',
  'otp',
  'oauth',
  'csrf',
  'xsrf',
  'csrf_token',
  'xsrf_token',
  'hash',
  'hmac',
  'magic_link',
  'reset_token',
  'invite_code',
  'verification_code',
  'session',
  'session_id',
  'sessionid',
  'sess',
  'jsessionid',
  'phpsessid',
  'aspsessionid',
  'sid',
  'cookie',
  'cookies',
  'credential',
  'credentials',
  'code',
  'state',
  'nonce',
  'sig',
  'signature',
  'jwt',
  'bearer',
  'private',
  'client_secret',

  // Personal & Account Identifiers
  'email',
  'e-mail',
  'e_mail',
  'mail',
  'user',
  'username',
  'user_name',
  'user_id',
  'userid',
  'uid',
  'account',
  'account_id',
  'accountid',
  'member',
  'member_id',
  'customer',
  'customer_id',
  'client_id',
  'login',
  'profile',
  'profile_id',
  'subscriber',
  'subscriber_id',
  'phone',
  'phone_number',
  'mobile',
  'tel',
  'name',
  'full_name',
  'fullname',
  'first_name',
  'firstname',
  'last_name',
  'lastname',
  'address',
  'street',
  'zip',
  'postal',
  'dob',
  'ssn',

  // Marketing, Tracking & Advertising Identifiers
  'fbclid',
  'gclid',
  'gclsrc',
  'dclid',
  'msclkid',
  'twclid',
  'yclid',
  'ttclid',
  'sc_lid',
  'mc_cid',
  'mc_eid',
  '_ga',
  '_gl',
  '_hsenc',
  '_hsmi',
  '_openstat',
  'igshid',
  'si',
  'ref',
  'ref_src',
  'ref_url',
  'referrer',
]);

/**
 * Regex pattern matching compound sensitive parameter names delimited by underscores or hyphens
 * (e.g. auth_token, user_session, app_secret, client_key, access_token, user_email)
 */
const COMPOUND_SENSITIVE_PATTERN = /(?:^|[_-])(?:auth|token|secret|password|passwd|pwd|session|sess|apikey|api_key|credential|signature|jwt|bearer|email|mail|userid|user_id|uid|account|phone|mobile|ssn|dob|oauth|otp|csrf|xsrf|private|hash)(?:[_-]|$)/i;

/**
 * Pattern detecting email addresses or JWT/Bearer secrets inside arbitrary query parameter values
 */
const EMAIL_VALUE_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const JWT_VALUE_PATTERN = /^eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/;
const BEARER_VALUE_PATTERN = /^bearer\s+\S+/i;

/**
 * Known public measurement container ID pattern for Google Analytics / Google Tag Manager
 * e.g. G-XXXXXXXXXX, GTM-XXXXXXX, UA-XXXXX-Y
 */
const PUBLIC_MEASUREMENT_ID_PATTERN = /^(?:G-[A-Z0-9]+|GTM-[A-Z0-9]+|UA-[0-9]+-[0-9]+)$/i;

/**
 * Bounded grammar pattern for safe software version query parameter values
 * (e.g. ver=6.4.2, ver=11.4.0-dev.20261116, ver=7.2-beta5-65440, ver=6.5-RC1).
 *
 * Supported grammar:
 * 1. Base release: standard numeric sequence ^[0-9]+(?:\.[0-9]+)+
 * 2. Prerelease suffix (optional): strictly bounded to recognized release tags with numeric metadata:
 *    - dev: dev\.[0-9]+ (e.g. dev.20261116)
 *    - beta: beta[0-9]+(?:-[0-9]+)? (e.g. beta5-65440, beta1)
 *    - rc: rc(?:\.[0-9]+|[0-9]+) (e.g. RC1, rc.1, rc2)
 *    - alpha: alpha[0-9]+(?:-[0-9]+)? (e.g. alpha1, alpha2-12345)
 *
 * Strict constraint: Suffixes are strictly numeric and bounded.
 * Arbitrary alphabetic strings, tokens, identifiers, or session IDs are rejected.
 */
export const SAFE_VERSION_PATTERN =
  /^[0-9]+(?:\.[0-9]+)+(?:-(?:dev\.[0-9]+|beta[0-9]+(?:-[0-9]+)?|rc(?:\.[0-9]+|[0-9]+)|alpha[0-9]+(?:-[0-9]+)?))?$/i;

/**
 * Determines whether a query parameter key (and optional value) is sensitive, a tracking identifier,
 * or an arbitrary non-measurement identifier.
 */
export function isSensitiveQueryParam(rawKey: string, rawVal?: string): boolean {
  if (!rawKey || typeof rawKey !== 'string') return false;

  let decoded = rawKey;
  try {
    decoded = decodeURIComponent(rawKey);
  } catch {
    // Gracefully handle malformed URL encoding
  }

  const key = decoded.toLowerCase().trim();
  if (!key) return false;

  // 1. Prefix matches (utm_*)
  if (key.startsWith('utm_')) return true;

  // 2. Exact match in sensitive set
  if (SENSITIVE_PARAM_NAMES.has(key)) return true;

  // 3. Pattern match for compound credential/PII keys
  if (COMPOUND_SENSITIVE_PATTERN.test(key)) return true;

  // 3b. Value-based PII / secret checks (email addresses, JWTs, Bearer tokens)
  if (rawVal && typeof rawVal === 'string') {
    let decodedValForCheck = rawVal.trim();
    try {
      decodedValForCheck = decodeURIComponent(decodedValForCheck);
    } catch {
      // Keep trimmed value
    }
    if (
      EMAIL_VALUE_PATTERN.test(decodedValForCheck) ||
      JWT_VALUE_PATTERN.test(decodedValForCheck) ||
      BEARER_VALUE_PATTERN.test(decodedValForCheck)
    ) {
      return true;
    }
  }

  // 4. Value-aware inspection for generic 'id' and 'tid' parameters:
  // SiteStack analytics rules require 'id'/'tid' only for public GTM container IDs
  // or Google Analytics measurement tags. Arbitrary user, account, or database IDs are stripped.
  if (key === 'id' || key === 'tid') {
    if (!rawVal || typeof rawVal !== 'string') return true;
    let decodedVal = rawVal.trim();
    try {
      decodedVal = decodeURIComponent(decodedVal);
    } catch {
      // Keep trimmed value
    }
    if (!PUBLIC_MEASUREMENT_ID_PATTERN.test(decodedVal)) {
      return true; // Strip arbitrary non-measurement IDs
    }
  }

  // 5. Version parameter hardening:
  // 'v' is stripped because no supported production detection rule relies on it
  if (key === 'v') {
    return true;
  }

  // 'ver' is strictly validated against SemVer/numeric release pattern (e.g. 6.4.2, 11.4.0-dev.20261116)
  if (key === 'ver') {
    if (!rawVal || typeof rawVal !== 'string') return true;
    let decodedVal = rawVal.trim();
    try {
      decodedVal = decodeURIComponent(decodedVal);
    } catch {
      // Keep trimmed value
    }
    if (!SAFE_VERSION_PATTERN.test(decodedVal)) {
      return true; // Strip unvalidated or non-version values
    }
  }

  return false;
}

/**
 * Fallback sanitizer for malformed URLs or partially truncated query strings
 */
function sanitizeMalformedUrlString(raw: string): string {
  const noHash = raw.split('#')[0];
  if (!noHash) return '';

  const qIndex = noHash.indexOf('?');
  if (qIndex === -1) return noHash;

  const base = noHash.slice(0, qIndex);
  const query = noHash.slice(qIndex + 1);

  // Split on '&' or ';' (some legacy servers use ';' as delimiter)
  const pairs = query.split(/[&;]/);
  const cleanPairs: string[] = [];

  for (const pair of pairs) {
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    const key = eqIndex === -1 ? pair : pair.slice(0, eqIndex);
    const val = eqIndex === -1 ? '' : pair.slice(eqIndex + 1);
    if (!isSensitiveQueryParam(key, val)) {
      cleanPairs.push(pair);
    }
  }

  return cleanPairs.length > 0 ? `${base}?${cleanPairs.join('&')}` : base;
}

const NON_HTTP_INTERNAL_PREFIXES = [
  'about:',
  'chrome:',
  'chrome-error:',
  'chrome-extension:',
  'moz-extension:',
  'edge:',
  'edge-error:',
  'brave:',
  'brave-error:',
  'devtools:',
  'resource:',
  'view-source:',
  'file:',
];

/**
 * Sanitizes a resource asset URL:
 * - Strips authentication tokens, credentials, session IDs, personal data, and tracking parameters
 * - Strips URL userinfo credentials (username:password@) and hash fragments (#...)
 * - Preserves safe version-identifying parameters (e.g. ver=3.7.1, id=G-XXXXX, tid=G-XXXXX)
 * - Safely handles absolute URLs, protocol-relative URLs (//...), and relative URLs (/...)
 * - Never throws on malformed inputs
 */
export function sanitizeResourceUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  const lowerTrimmed = trimmed.toLowerCase();
  if (
    lowerTrimmed.startsWith('data:') ||
    lowerTrimmed.startsWith('blob:') ||
    lowerTrimmed.startsWith('javascript:') ||
    lowerTrimmed.startsWith('mailto:') ||
    lowerTrimmed.startsWith('tel:')
  ) {
    return '';
  }

  // Strip hash fragments
  const noHash = trimmed.split('#')[0];
  if (!noHash) return '';

  const lowerNoHash = noHash.toLowerCase();
  for (const prefix of NON_HTTP_INTERNAL_PREFIXES) {
    if (lowerNoHash.startsWith(prefix)) {
      return noHash.split('?')[0];
    }
  }

  // Identify URL shape
  const isProtocolRelative = noHash.startsWith('//');
  const isRelative = !isProtocolRelative && !/^https?:\/\//i.test(noHash);

  // Safe dummy origin for parsing relative paths
  const DUMMY_BASE = 'https://sitestack-relative.local';

  try {
    const urlToParse = isProtocolRelative
      ? `https:${noHash}`
      : isRelative
        ? `${DUMMY_BASE}${noHash.startsWith('/') ? '' : '/'}${noHash}`
        : noHash;

    const parsed = new URL(urlToParse);
    // Strip embedded userinfo credentials (e.g. https://user:pass@example.com)
    parsed.username = '';
    parsed.password = '';

    const cleanParams = new URLSearchParams();

    parsed.searchParams.forEach((val, key) => {
      if (!isSensitiveQueryParam(key, val)) {
        cleanParams.append(key, val);
      }
    });

    const search = cleanParams.toString();
    const searchSuffix = search ? `?${search}` : '';

    if (isRelative) {
      // Reconstruct relative path preserving leading slash style
      const path = noHash.startsWith('/') ? parsed.pathname : parsed.pathname.replace(/^\//, '');
      return `${path}${searchSuffix}`;
    }

    if (isProtocolRelative) {
      return `//${parsed.host}${parsed.pathname}${searchSuffix}`;
    }

    return `${parsed.protocol}//${parsed.host}${parsed.pathname}${searchSuffix}`;
  } catch {
    return sanitizeMalformedUrlString(noHash);
  }
}

/**
 * Sanitizes an evidence source string.
 * Supports clean URLs, relative paths, and legacy truncated strings containing query arguments.
 */
export function sanitizeResourceEvidenceString(rawSource: string): string {
  if (!rawSource || typeof rawSource !== 'string') return '';
  const trimmed = rawSource.trim();
  if (!trimmed) return '';

  if (!trimmed.includes('?') && !trimmed.includes('#')) return trimmed;

  return sanitizeMalformedUrlString(trimmed);
}

/**
 * Normalizes and sanitizes a scanned website URL:
 * - Preserves protocol, hostname, port, and pathname
 * - Strips userinfo credentials, sensitive query arguments, tokens, PII, and tracking parameters
 * - Strips URL hash fragments (#...)
 */
export function normalizeScanUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  const lower = trimmed.toLowerCase();
  for (const prefix of NON_HTTP_INTERNAL_PREFIXES) {
    if (lower.startsWith(prefix)) {
      return trimmed.split('#')[0].split('?')[0];
    }
  }

  const withProtocol =
    lower.startsWith('http://') || lower.startsWith('https://')
      ? trimmed
      : trimmed.includes('/')
        ? trimmed
        : `https://${trimmed}`;

  return sanitizeResourceUrl(withProtocol);
}
