import { describe, it, expect } from 'vitest';
import { SUPPORTED_LOCALES, TRANSLATIONS, type SupportedLocale } from '../src/lib/i18n';
import { AUTH_I18N } from '../src/lib/authI18n';
import { PRICING_I18N } from '../src/lib/pricingI18n';
import { getSystemPagesI18n } from '../src/lib/systemPagesI18n';
import { MODALS_I18N } from '../src/lib/modalsI18n';
import { MOCK_I18N } from '../src/lib/mockI18n';
import { HISTORY_I18N } from '../src/lib/historyI18n';
import { HUD_I18N } from '../src/lib/hudI18n';
import { LEGAL_I18N } from '../src/lib/legalI18n';
import { SIMULATOR_I18N } from '../src/lib/simulatorI18n';
import { SETTINGS_I18N } from '../src/lib/settingsI18n';
import { ARENA_I18N } from '../src/lib/arenaI18n';
import { GUIDE_I18N } from '../src/lib/guideI18n';
import { PROFILE_I18N } from '../src/lib/profileI18n';
import { HOME_I18N } from '../src/lib/homeI18n';
import { LUX_I18N } from '../src/lib/luxI18n';


describe('i18n 10-Locale Exhaustive Coverage', () => {
  const expectedLocales: SupportedLocale[] = ['ua', 'en', 'pl', 'de', 'fr', 'es', 'pt', 'it', 'cs', 'nl'];

  it('supports all 10 defined locales in SUPPORTED_LOCALES', () => {
    expect(SUPPORTED_LOCALES).toEqual(expectedLocales);
  });

  it('contains valid translations for all 10 locales in core TRANSLATIONS', () => {
    for (const loc of expectedLocales) {
      const t = TRANSLATIONS[loc];
      expect(t, `Missing core translation for ${loc}`).toBeDefined();
      expect(t.common.save.length).toBeGreaterThan(0);
      expect(t.nav.pricing.length).toBeGreaterThan(0);
      expect(t.hero.line1.length).toBeGreaterThan(0);
      expect(t.settings.title.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in AUTH_I18N', () => {
    for (const loc of expectedLocales) {
      const a = AUTH_I18N[loc];
      expect(a, `Missing auth translation for ${loc}`).toBeDefined();
      expect(a.login.portalTitle.length).toBeGreaterThan(0);
      expect(a.signup.title.length).toBeGreaterThan(0);
      expect(a.signup.roles.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in PRICING_I18N', () => {
    for (const loc of expectedLocales) {
      const p = PRICING_I18N[loc];
      expect(p, `Missing pricing translation for ${loc}`).toBeDefined();
      expect(p.plans.free.name.length).toBeGreaterThan(0);
      expect(p.plans.pro.name.length).toBeGreaterThan(0);
      expect(p.plans.life.name.length).toBeGreaterThan(0);
      expect(p.matrix.rows.length).toBeGreaterThan(0);
      expect(p.faq.items.length).toBeGreaterThan(0);
    }
  });

  it('contains password reset copy and honest stealth labels without fabricated stats in AUTH_I18N', () => {
    for (const loc of expectedLocales) {
      const a = AUTH_I18N[loc];
      expect(a.login.forgotPasswordLink.length).toBeGreaterThan(0);
      expect(a.forgotPassword).toBeDefined();
      expect(Object.values(a.forgotPassword).every((v) => typeof v !== 'string' || v.length > 0)).toBe(true);
      expect(a.resetPassword).toBeDefined();
      expect(Object.values(a.resetPassword).every((v) => typeof v !== 'string' || v.length > 0)).toBe(true);
      const raw = JSON.stringify(a);
      expect(raw).not.toMatch(/1[,.\s\u00a0]?420/);
      expect(raw).not.toContain('GHOST CLEARANCE LEVEL 1');
    }
  });

  it('contains honest billing, refund policy, and non-contradictory telemetry copy in LEGAL_I18N', () => {
    for (const loc of expectedLocales) {
      const l = LEGAL_I18N[loc];
      expect(l.terms.refundTitle?.length ?? 0).toBeGreaterThan(0);
      expect(l.terms.refundText?.length ?? 0).toBeGreaterThan(0);
      const raw = JSON.stringify(l);
      expect(raw).toContain('Stripe');
      expect(raw).toContain('Lemon Squeezy');
      expect(raw).toContain('Monobank');
      expect(raw).toContain('support@ghostboard.ai');
      expect(raw.toLowerCase()).not.toContain('zero external telemetry');
      expect(raw.toLowerCase()).not.toContain('100% local in your browser only');
    }
  });

  it('contains no fabricated numbers or stale latency strings in HOME_I18N', () => {
    for (const loc of expectedLocales) {
      const raw = JSON.stringify(HOME_I18N[loc]);
      expect(raw).not.toMatch(/14[,.\s\u00a0]?000/);
      expect(raw).not.toContain('0.00%');
      expect(raw).not.toContain('~180ms');
    }
  });

  it('contains zero Cyrillic leakage in non-ua locales across public dictionaries', () => {
    const cyrillicRe = /[\u0400-\u04FF]/;
    for (const loc of expectedLocales) {
      if (loc === 'ua') continue;
      expect(JSON.stringify(HOME_I18N[loc]), `HOME_I18N[${loc}]`).not.toMatch(cyrillicRe);
      expect(JSON.stringify(AUTH_I18N[loc]), `AUTH_I18N[${loc}]`).not.toMatch(cyrillicRe);
      expect(JSON.stringify(PRICING_I18N[loc]), `PRICING_I18N[${loc}]`).not.toMatch(cyrillicRe);
      expect(JSON.stringify(LEGAL_I18N[loc]), `LEGAL_I18N[${loc}]`).not.toMatch(cyrillicRe);
      expect(JSON.stringify(MODALS_I18N[loc]), `MODALS_I18N[${loc}]`).not.toMatch(cyrillicRe);
    }
  });

  it('provides full Polish (pl) and English system page dictionaries including new download & diagnostic strings', () => {
    for (const loc of ['en', 'ua', 'pl'] as const) {
      const sys = getSystemPagesI18n(loc);
      expect(sys.smartDownloadButton.releaseMeta.length).toBeGreaterThan(0);
      expect(sys.downloadPage.guestQrTitle.length).toBeGreaterThan(0);
      expect(sys.guideSections.diagnosticWidget.tabAudioLabel.length).toBeGreaterThan(0);
      if (loc !== 'ua') {
        expect(JSON.stringify(sys), `systemPagesI18N[${loc}]`).not.toMatch(/[\u0400-\u04FF]/);
      }
    }
  });

  it('contains valid translations for all 10 locales in MODALS_I18N', () => {
    for (const loc of expectedLocales) {
      const m = MODALS_I18N[loc];
      expect(m, `Missing modals translation for ${loc}`).toBeDefined();
      expect(m.soundcheck.title.length).toBeGreaterThan(0);
      expect(m.soundcheck.testSpeechText.length).toBeGreaterThan(0);
      expect(m.soundcheck.step1Title.length).toBeGreaterThan(0);
      expect(m.soundcheck.step2Title.length).toBeGreaterThan(0);
      expect(m.soundcheck.step3Title.length).toBeGreaterThan(0);
      expect(m.soundcheck.tabAudioAlert.length).toBeGreaterThan(0);
      expect(m.soundcheck.voicePlaying.length).toBeGreaterThan(0);
      expect(m.soundcheck.stopVoice.length).toBeGreaterThan(0);
      expect(m.soundcheck.checkSource.length).toBeGreaterThan(0);
      expect(m.soundcheck.checkVolume.length).toBeGreaterThan(0);
      expect(m.soundcheck.checkSTT.length).toBeGreaterThan(0);
      expect(m.soundcheck.transcriptionPlaceholder.length).toBeGreaterThan(0);
      expect(m.trial.title.length).toBeGreaterThan(0);
      expect(m.companion.title.length).toBeGreaterThan(0);
      expect(m.scorecard.matrixTitle.length).toBeGreaterThan(0);
      expect(m.profile.title.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in MOCK_I18N', () => {
    for (const loc of expectedLocales) {
      const mock = MOCK_I18N[loc];
      expect(mock, `Missing mock translation for ${loc}`).toBeDefined();
      expect(mock.title.length).toBeGreaterThan(0);
      expect(mock.evaluateBtn.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in HISTORY_I18N', () => {
    for (const loc of expectedLocales) {
      const h = HISTORY_I18N[loc];
      expect(h, `Missing history translation for ${loc}`).toBeDefined();
      expect(h.title.length).toBeGreaterThan(0);
      expect(h.exportMd.length).toBeGreaterThan(0);
      expect(h.recent.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in HUD_I18N', () => {
    for (const loc of expectedLocales) {
      const hud = HUD_I18N[loc];
      expect(hud, `Missing HUD translation for ${loc}`).toBeDefined();
      expect(hud.dock.startSession.length).toBeGreaterThan(0);
      expect(hud.dock.stopSession.length).toBeGreaterThan(0);
      expect(hud.welcome.readyTitle.length).toBeGreaterThan(0);
      expect(hud.transcript.enterPrompt.length).toBeGreaterThan(0);
      expect(hud.transcript.candidateSpeechLabel.length).toBeGreaterThan(0);
      expect(hud.transcript.candidateShieldNote.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in LUX_I18N', () => {
    for (const loc of expectedLocales) {
      const lux = LUX_I18N[loc];
      expect(lux, `Missing lux translation for ${loc}`).toBeDefined();
      expect(lux.status.listening.length).toBeGreaterThan(0);
      expect(lux.status.paused.length).toBeGreaterThan(0);
      expect(lux.hook.length).toBeGreaterThan(0);
      expect(lux.points.length).toBeGreaterThan(0);
      expect(lux.kbd.screenshot.length).toBeGreaterThan(0);
      expect(lux.disguise.exitHint.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in LEGAL_I18N', () => {
    for (const loc of expectedLocales) {
      const leg = LEGAL_I18N[loc];
      expect(leg, `Missing legal translation for ${loc}`).toBeDefined();
      expect(leg.privacy.title.length).toBeGreaterThan(0);
      expect(leg.terms.title.length).toBeGreaterThan(0);
      expect(leg.privacy.sec1Title.length).toBeGreaterThan(0);
      expect(leg.terms.sec1Title.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in SIMULATOR_I18N', () => {
    for (const loc of expectedLocales) {
      const sim = SIMULATOR_I18N[loc];
      expect(sim, `Missing simulator translation for ${loc}`).toBeDefined();
      expect(sim.badge.length).toBeGreaterThan(0);
      expect(sim.title.length).toBeGreaterThan(0);
      expect(sim.backToPricing.length).toBeGreaterThan(0);
      expect(sim.payBtn('29').length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in SETTINGS_I18N', () => {
    for (const loc of expectedLocales) {
      const set = SETTINGS_I18N[loc];
      expect(set, `Missing settings translation for ${loc}`).toBeDefined();
      expect(set.title.length).toBeGreaterThan(0);
      expect(set.saveKeysBtn.length).toBeGreaterThan(0);
      expect(set.guides.macos.title.length).toBeGreaterThan(0);
      expect(set.guides.windows.title.length).toBeGreaterThan(0);
      expect(set.guides.linux.title.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in ARENA_I18N', () => {
    for (const loc of expectedLocales) {
      const arena = ARENA_I18N[loc];
      expect(arena, `Missing arena translation for ${loc}`).toBeDefined();
      expect(arena.headerTitle.length).toBeGreaterThan(0);
      expect(arena.startBtn.length).toBeGreaterThan(0);
      expect(arena.tracks.length).toBe(3);
      expect(arena.levels.length).toBe(4);
      expect(arena.submitAnswerBtn.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in GUIDE_I18N', () => {
    for (const loc of expectedLocales) {
      const g = GUIDE_I18N[loc];
      expect(g, `Missing guide translation for ${loc}`).toBeDefined();
      expect(g.heroBadge.length).toBeGreaterThan(0);
      expect(g.tabStealth.length).toBeGreaterThan(0);
      expect(g.tabAudio.length).toBeGreaterThan(0);
      expect(g.tabPsychology.length).toBeGreaterThan(0);
      expect(g.tabChecklist.length).toBeGreaterThan(0);
      expect(g.checklistItems.length).toBe(6);
      expect(g.psychRule1Title.length).toBeGreaterThan(0);
      expect(g.ctaTitle.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in PROFILE_I18N', () => {
    for (const loc of expectedLocales) {
      const p = PROFILE_I18N[loc];
      expect(p, `Missing profile translation for ${loc}`).toBeDefined();
      expect(p.devicesTitle.length).toBeGreaterThan(0);
      expect(p.changePasswordTitle.length).toBeGreaterThan(0);
      expect(p.revokeBtn.length).toBeGreaterThan(0);
    }
  });

  it('contains valid translations for all 10 locales in HOME_I18N', () => {
    for (const loc of expectedLocales) {
      const h = HOME_I18N[loc];
      expect(h, `Missing home translation for ${loc}`).toBeDefined();
      expect(h.title.length).toBeGreaterThan(0);
      expect(h.stealthLens.title.length).toBeGreaterThan(0);
      expect(h.tickerDemo.title.length).toBeGreaterThan(0);
      expect(h.workflow.title.length).toBeGreaterThan(0);
      expect(h.devices.title.length).toBeGreaterThan(0);
      expect(h.faq.title.length).toBeGreaterThan(0);

      // Verify new Dark Tech Luxury landing schema parity across all 10 locales
      expect(h.hero.title.length).toBeGreaterThan(0);
      expect(h.hero.ctaPrimary.length).toBeGreaterThan(0);
      expect(h.simulator.title.length).toBeGreaterThan(0);
      expect(h.simulator.viewToggle.candidateLabel.length).toBeGreaterThan(0);
      expect(h.simulator.viewToggle.recruiterLabel.length).toBeGreaterThan(0);
      expect(h.simulator.scenarios.behavioral.question.length).toBeGreaterThan(0);
      expect(h.simulator.scenarios.systemDesign.question.length).toBeGreaterThan(0);
      expect(h.simulator.scenarios.bilingual.question.length).toBeGreaterThan(0);
      expect(h.bento.title.length).toBeGreaterThan(0);
      expect(h.bento.cardKernel.title.length).toBeGreaterThan(0);
      expect(h.bento.cardEyeline.title.length).toBeGreaterThan(0);
      expect(h.setup.title.length).toBeGreaterThan(0);
      expect(h.setup.step1.title.length).toBeGreaterThan(0);
      expect(h.pricing.title.length).toBeGreaterThan(0);
      expect(h.pricing.sandbox.name.length).toBeGreaterThan(0);
      expect(h.pricing.offerPack.name.length).toBeGreaterThan(0);
      expect(h.pricing.unlimited.name.length).toBeGreaterThan(0);
      expect(h.downloadCta.title.length).toBeGreaterThan(0);
      expect(h.footerCta.title.length).toBeGreaterThan(0);
    }
  });
});


