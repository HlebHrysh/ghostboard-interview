export async function register() {
  // Fail-fast at server startup (not during `next build`) if production infra env is missing.
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NODE_ENV === 'production' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    try {
      const { assertProductionEnv, validateCriticalSecurityEnv } = await import('./lib/envGuard');
      assertProductionEnv();
      validateCriticalSecurityEnv();
      const { assertSessionSecretValid } = await import('./lib/server/session');
      assertSessionSecretValid();
    } catch (err) {
      const { logger } = await import('./lib/logger');
      logger.error('[FATAL] Production server startup validation failed', undefined, err);
      process.exit(1);
    }
  }
}
