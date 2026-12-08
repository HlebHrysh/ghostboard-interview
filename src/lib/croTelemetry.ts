'use client';

export type FunnelEventName =
  | 'hero_cta_download_clicked'
  | 'hero_hud_mode_toggled'
  | 'simulator_question_triggered'
  | 'stealth_toggle_switched'
  | 'language_switched'
  | 'pricing_plan_selected'
  | 'checkout_started'
  | 'checkout_auth_redirect'
  | 'faq_fear_expanded'
  | 'footer_cta_launch_clicked'
  | 'footer_cta_download_clicked';

export interface FunnelEventPayload {
  locale?: string;
  os?: string;
  target?: string;
  plan?: string;
  questionId?: string;
  mode?: 'candidate' | 'share' | 'recruiter';
  [key: string]: unknown;
}

export function trackFunnelEvent(eventName: FunnelEventName, payload?: FunnelEventPayload): void {
  if (typeof window === 'undefined') return;

  const resolvedPayload = {
    eventName,
    timestamp: Date.now(),
    url: window.location.pathname,
    ...payload,
  };

  // 1. Send non-blocking beacon to backend funnel analytics endpoint
  try {
    const body = JSON.stringify(resolvedPayload);
    const beaconSent =
      typeof navigator !== 'undefined' &&
      typeof navigator.sendBeacon === 'function' &&
      navigator.sendBeacon(
        '/api/analytics/funnel',
        new Blob([body], { type: 'application/json' }),
      );

    if (!beaconSent && typeof fetch === 'function') {
      void fetch('/api/analytics/funnel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // Analytics must never interrupt UX
  }

  // 2. Dispatch custom browser event & forward to PostHog if present
  try {
    const customEvent = new CustomEvent('ghostboard_funnel_event', { detail: resolvedPayload });
    window.dispatchEvent(customEvent);

    const win = window as unknown as {
      posthog?: { capture?: (event: string, properties?: Record<string, unknown>) => void };
    };
    win.posthog?.capture?.(eventName, resolvedPayload);
  } catch {
    // Ignore environments where CustomEvent fails
  }
}
