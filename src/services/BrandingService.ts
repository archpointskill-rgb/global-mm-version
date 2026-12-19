export interface PracticeBranding {
  practiceName: string;
  tagline: string;
  accentColor: string;
  footerText: string;
  logoDataUrl?: string;
}

const BRANDING_STORAGE_KEY = 'ekasa_practice_branding_v1';

export const DEFAULT_PRACTICE_BRANDING: PracticeBranding = {
  practiceName: 'EKASA Global',
  tagline: 'Arch Point Wellness Pvt. Ltd. · Multi-Modal Personality & Advisory Report',
  accentColor: '#1E3A5F',
  footerText: 'Prepared confidentially by Arch Point Wellness Pvt. Ltd. (EKASA)',
};

export function loadPracticeBranding(): PracticeBranding {
  try {
    const raw = window.localStorage.getItem(BRANDING_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PRACTICE_BRANDING };
    const parsed = JSON.parse(raw) as Partial<PracticeBranding>;
    return {
      practiceName: parsed.practiceName?.trim() || DEFAULT_PRACTICE_BRANDING.practiceName,
      tagline: parsed.tagline?.trim() || DEFAULT_PRACTICE_BRANDING.tagline,
      accentColor: /^#[0-9a-fA-F]{6}$/.test(parsed.accentColor || '')
        ? parsed.accentColor!
        : DEFAULT_PRACTICE_BRANDING.accentColor,
      footerText: parsed.footerText?.trim() || DEFAULT_PRACTICE_BRANDING.footerText,
      ...(parsed.logoDataUrl ? { logoDataUrl: parsed.logoDataUrl } : {}),
    };
  } catch {
    return { ...DEFAULT_PRACTICE_BRANDING };
  }
}

export function savePracticeBranding(branding: PracticeBranding): PracticeBranding {
  const sanitized: PracticeBranding = {
    practiceName: branding.practiceName.trim() || DEFAULT_PRACTICE_BRANDING.practiceName,
    tagline: branding.tagline.trim() || DEFAULT_PRACTICE_BRANDING.tagline,
    accentColor: /^#[0-9a-fA-F]{6}$/.test(branding.accentColor || '')
      ? branding.accentColor
      : DEFAULT_PRACTICE_BRANDING.accentColor,
    footerText: branding.footerText.trim() || DEFAULT_PRACTICE_BRANDING.footerText,
    ...(branding.logoDataUrl ? { logoDataUrl: branding.logoDataUrl } : {}),
  };
  try {
    window.localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(sanitized));
    window.dispatchEvent(new Event('ekasa-branding-updated'));
  } catch {
    // Gracefully skip if localStorage quota is exceeded by a large logo image
    const withoutLogo: PracticeBranding = { ...sanitized, logoDataUrl: undefined };
    window.localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(withoutLogo));
    window.dispatchEvent(new Event('ekasa-branding-updated'));
  }
  return sanitized;
}

export function resetPracticeBranding(): PracticeBranding {
  window.localStorage.removeItem(BRANDING_STORAGE_KEY);
  window.dispatchEvent(new Event('ekasa-branding-updated'));
  return { ...DEFAULT_PRACTICE_BRANDING };
}
