import { NextResponse } from 'next/server';
import {
  verifyLemonSqueezySignature,
  type LemonWebhookPayload,
} from './lemonsqueezy';
import {
  verifyMonobankWebhookSignature,
  type MonobankWebhookPayload,
} from './monobank';
import {
  BillingDatabaseUnavailableError,
  fulfillPaymentWebhook,
  revokePaymentByInvoiceOrUser,
  updateUserSubscriptionCancelState,
  type FulfillWebhookResult,
} from './paymentStore';
import {
  getIso4217CurrencyCode,
  normalizeCurrency,
  resolveBillingPlan,
  type BillingCurrency,
  type BillingInterval,
  type BillingProvider,
  type TargetPaidPlan,
} from './plans';
import { lookupPendingCheckout } from './providers';
import {
  isSandboxAllowed,
  verifySandboxSignature,
  type SandboxWebhookPayload,
} from './sandbox';
import { verifyStripeWebhookSignature } from './stripe';
import { logger } from '@/lib/logger';

export function detectWebhookProvider(
  headers: Headers,
  explicitProvider?: string | null,
): BillingProvider | null {
  const cleanExplicit = (explicitProvider || '').trim().toLowerCase();
  if (
    cleanExplicit === 'monobank' ||
    cleanExplicit === 'lemonsqueezy' ||
    cleanExplicit === 'stripe' ||
    cleanExplicit === 'sandbox'
  ) {
    return cleanExplicit;
  }

  if (headers.get('x-sign')) return 'monobank';
  if (headers.get('x-signature') || headers.get('x-event-name')) {
    return 'lemonsqueezy';
  }
  if (headers.get('stripe-signature')) return 'stripe';
  if (headers.get('x-sandbox-signature')) return 'sandbox';
  return null;
}

function currencyFromIsoNumeric(ccy?: number): BillingCurrency {
  if (ccy === 980) return 'UAH';
  if (ccy === 978) return 'EUR';
  if (ccy === 840) return 'USD';
  return 'UAH';
}

function parsePipeReference(reference?: string | null): {
  userId?: string;
  planId?: string;
  email?: string;
} {
  if (!reference || !reference.includes('|')) return {};
  const [, userId, planId, fourth] = reference.split('|');
  return {
    userId: userId || undefined,
    planId: planId || undefined,
    email: fourth && fourth.includes('@') ? fourth : undefined,
  };
}

export async function processVerifiedWebhookRequest(params: {
  rawBody: string;
  headers: Headers;
  explicitProvider?: string | null;
  forceProvider?: BillingProvider;
}): Promise<NextResponse> {
  const provider =
    params.forceProvider ||
    detectWebhookProvider(params.headers, params.explicitProvider);

  if (!provider) {
    return NextResponse.json(
      {
        error:
          'Unable to determine billing provider (pass ?provider=monobank|lemonsqueezy|stripe|sandbox or standard provider signature header).',
      },
      { status: 400 },
    );
  }

  // 1. Cryptographic signature check FIRST
  if (provider === 'monobank') {
    const check = await verifyMonobankWebhookSignature(
      params.rawBody,
      params.headers.get('x-sign'),
    );
    if (!check.valid) {
      return NextResponse.json(
        {
          error: check.reason || 'Invalid Monobank X-Sign signature',
          provider: 'monobank',
        },
        { status: 401 },
      );
    }
  } else if (provider === 'lemonsqueezy') {
    const check = verifyLemonSqueezySignature(
      params.rawBody,
      params.headers.get('x-signature'),
    );
    if (!check.valid) {
      return NextResponse.json(
        {
          error: check.reason || 'Invalid Lemon Squeezy X-Signature',
          provider: 'lemonsqueezy',
        },
        { status: 401 },
      );
    }
  } else if (provider === 'stripe') {
    const check = verifyStripeWebhookSignature(
      params.rawBody,
      params.headers.get('stripe-signature'),
    );
    if (!check.valid) {
      return NextResponse.json(
        {
          error: check.reason || 'Invalid Stripe-Signature',
          provider: 'stripe',
        },
        { status: 400 },
      );
    }
  } else if (provider === 'sandbox') {
    if (!isSandboxAllowed()) {
      return NextResponse.json(
        {
          error: 'Sandbox webhook provider is disabled in production',
          provider: 'sandbox',
        },
        { status: 403 },
      );
    }
    const check = verifySandboxSignature(
      params.rawBody,
      params.headers.get('x-sandbox-signature'),
    );
    if (!check.valid) {
      return NextResponse.json(
        {
          error: check.reason || 'Invalid Sandbox HMAC signature',
          provider: 'sandbox',
        },
        { status: 401 },
      );
    }
  }

  // 2. Parse verified payload
  let parsed: unknown;
  try {
    parsed = JSON.parse(params.rawBody);
  } catch {
    return NextResponse.json(
      { error: 'Malformed JSON webhook body' },
      { status: 400 },
    );
  }

  try {
    let result: FulfillWebhookResult | null = null;

    if (provider === 'monobank') {
      const mono = parsed as MonobankWebhookPayload;
      if (!mono?.invoiceId || !mono?.status) {
        return NextResponse.json(
          { error: 'Monobank payload missing invoiceId or status' },
          { status: 400 },
        );
      }

      if (mono.status === 'reversed') {
        const rev = await revokePaymentByInvoiceOrUser({
          provider: 'monobank',
          invoiceId: mono.invoiceId,
          reason: 'monobank_invoice_reversed',
        });
        return NextResponse.json({
          received: true,
          revoked: rev.revoked,
          provider: 'monobank',
          status: mono.status,
          invoiceId: mono.invoiceId,
          userId: rev.userId,
        });
      }

      if (mono.status !== 'success') {
        return NextResponse.json({
          received: true,
          ignored: true,
          provider: 'monobank',
          status: mono.status,
          invoiceId: mono.invoiceId,
        });
      }

      const pending = await lookupPendingCheckout({
        invoiceId: mono.invoiceId,
        reference: mono.reference,
      });
      const parsedRef = parsePipeReference(mono.reference);
      const planDef = resolveBillingPlan(
        pending?.planId || parsedRef.planId,
        pending?.interval,
      );

      if (pending) {
        const expectedCcy = getIso4217CurrencyCode(pending.currency);
        const receivedAmount = mono.finalAmount ?? mono.amount ?? 0;
        if (
          receivedAmount < pending.amountMinor ||
          (typeof mono.ccy === 'number' && mono.ccy !== expectedCcy)
        ) {
          logger.child({ component: 'monobankWebhook' }).warn('Monobank amount or currency mismatch', {
            invoiceId: mono.invoiceId,
            receivedAmount,
            expectedAmount: pending.amountMinor,
            receivedCcy: mono.ccy,
            expectedCcy,
          });
          return NextResponse.json(
            { error: 'Payment amount or currency mismatch' },
            { status: 400 },
          );
        }
      }

      result = await fulfillPaymentWebhook({
        provider: 'monobank',
        providerEventId: `mono:${mono.invoiceId}:success`,
        invoiceId: mono.invoiceId,
        userId: pending?.userId || parsedRef.userId || null,
        email: pending?.email || parsedRef.email || null,
        planId: pending?.planId || planDef.id,
        targetPlan: pending?.targetPlan || planDef.targetPlan,
        interval: pending?.interval || planDef.interval,
        amountMinor:
          mono.finalAmount ??
          mono.amount ??
          pending?.amountMinor ??
          planDef.amountsMinor.UAH,
        currency: pending?.currency || currencyFromIsoNumeric(mono.ccy),
        signatureStatus: 'verified_ecdsa',
        reference: mono.reference || pending?.reference || null,
        cardToken: mono.walletData?.cardToken || null,
        walletId: mono.walletData?.walletId || null,
      });
    } else if (provider === 'lemonsqueezy') {
      const ls = parsed as LemonWebhookPayload;
      const eventName =
        ls.meta?.event_name || params.headers.get('x-event-name') || '';
      const attrs = ls.data?.attributes;
      const canonicalOrderId = String(
        attrs?.order_id ||
          attrs?.first_order_item?.order_id ||
          (ls.data?.type === 'orders' ? ls.data?.id : '') ||
          ls.data?.id ||
          '',
      );
      const orderId = canonicalOrderId || String(ls.data?.id || '');
      const subscriptionId =
        ls.data?.type === 'subscriptions'
          ? String(ls.data?.id || '')
          : attrs?.subscription_id
            ? String(attrs.subscription_id)
            : null;
      const custom = ls.meta?.custom_data || {};

      if (eventName === 'subscription_cancelled') {
        await updateUserSubscriptionCancelState({
          userId: custom.user_id || null,
          email: custom.email || attrs?.user_email || null,
          provider: 'lemonsqueezy',
          subscriptionId,
          cancelAtPeriodEnd: true,
          planExpiresAt: attrs?.ends_at ?? attrs?.renews_at ?? undefined,
        });
        return NextResponse.json({
          received: true,
          cancelAtPeriodEnd: true,
          provider: 'lemonsqueezy',
          eventName,
          orderId,
        });
      }

      const paidEvents = new Set([
        'order_created',
        'subscription_created',
        'subscription_payment_success',
      ]);
      const revokeEvents = new Set([
        'order_refunded',
        'subscription_expired',
      ]);

      if (revokeEvents.has(eventName)) {
        const rev = await revokePaymentByInvoiceOrUser({
          provider: 'lemonsqueezy',
          invoiceId: orderId || custom.reference || null,
          subscriptionId,
          email: custom.email || attrs?.user_email || null,
          userId: custom.user_id || null,
          reason: `lemonsqueezy_${eventName}`,
        });
        return NextResponse.json({
          received: true,
          revoked: rev.revoked,
          provider: 'lemonsqueezy',
          eventName,
          orderId,
          userId: rev.userId,
        });
      }

      if (!paidEvents.has(eventName)) {
        return NextResponse.json({
          received: true,
          ignored: true,
          provider: 'lemonsqueezy',
          eventName,
          orderId,
        });
      }

      const pending = await lookupPendingCheckout({
        invoiceId: orderId,
        reference: custom.reference,
      });
      const planDef = resolveBillingPlan(
        custom.plan_id || pending?.planId,
        (custom.interval as BillingInterval) || pending?.interval,
      );

      const isRenewal =
        eventName === 'subscription_payment_success' &&
        attrs?.billing_reason === 'renewal';
      const invoiceId = isRenewal
        ? String(ls.data?.id || orderId || `ls_ren_${Date.now()}`)
        : orderId || custom.reference || `ls_${Date.now()}`;
      // Share canonical idempotency key across order_created / subscription_created / initial subscription_payment_success
      const canonicalEventId = isRenewal
        ? `ls:inv:${invoiceId}`
        : `ls:order:${invoiceId}`;

      result = await fulfillPaymentWebhook({
        provider: 'lemonsqueezy',
        providerEventId: canonicalEventId,
        invoiceId,
        subscriptionId,
        userId: custom.user_id || pending?.userId || null,
        email:
          custom.email ||
          attrs?.user_email ||
          pending?.email ||
          null,
        planId: custom.plan_id || planDef.id,
        targetPlan:
          (custom.target_plan as TargetPaidPlan) ||
          pending?.targetPlan ||
          planDef.targetPlan,
        interval:
          (custom.interval as BillingInterval) ||
          pending?.interval ||
          planDef.interval,
        amountMinor:
          attrs?.total ??
          pending?.amountMinor ??
          planDef.amountsMinor.USD,
        currency: normalizeCurrency(
          attrs?.currency || custom.currency || pending?.currency || 'USD',
        ),
        signatureStatus: 'verified_hmac',
        reference: custom.reference || pending?.reference || null,
        explicitExpiresAt: attrs?.renews_at ?? undefined,
      });
    } else if (provider === 'stripe') {
      const evt = parsed as {
        id?: string;
        type?: string;
        data?: { object?: Record<string, unknown> };
      };
      const eventType = evt.type || '';
      const paidTypes = new Set([
        'checkout.session.completed',
        'invoice.paid',
        'invoice.payment_succeeded',
      ]);
      const revokeTypes = new Set([
        'charge.refunded',
        'charge.dispute.created',
        'customer.subscription.deleted',
      ]);

      if (eventType === 'invoice.payment_failed') {
        const obj = (evt.data?.object || {}) as {
          id?: string;
          customer?: string | null;
        };
        logger.child({ component: 'stripeWebhook' }).warn('Stripe invoice payment failed', {
          eventId: evt.id,
          invoiceId: obj.id,
          stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : undefined,
        });
        return NextResponse.json({
          received: true,
          provider: 'stripe',
          eventType,
          paymentFailed: true,
        });
      }

      if (eventType === 'customer.subscription.updated') {
        const subObj = (evt.data?.object || {}) as {
          id?: string;
          status?: string;
          customer?: string | null;
          cancel_at_period_end?: boolean;
          current_period_end?: number;
          metadata?: Record<string, string>;
        };
        const stripeCustomerId = typeof subObj.customer === 'string' ? subObj.customer : null;
        const subStatus = typeof subObj.status === 'string' ? subObj.status : '';
        // Never revoke immediately on transient 'past_due'; allow Stripe Smart Retries to recover
        if (['canceled', 'unpaid', 'incomplete_expired'].includes(subStatus)) {
          const rev = await revokePaymentByInvoiceOrUser({
            provider: 'stripe',
            providerEventId: evt.id || null,
            subscriptionId: subObj.id || null,
            userId: subObj.metadata?.userId || null,
            stripeCustomerId,
            email: subObj.metadata?.userEmail || null,
            reason: `stripe_subscription_${subStatus}`,
          });
          return NextResponse.json({
            received: true,
            revoked: rev.revoked,
            provider: 'stripe',
            eventType,
            userId: rev.userId,
          });
        }

        const periodEndIso =
          typeof subObj.current_period_end === 'number'
            ? new Date(subObj.current_period_end * 1000).toISOString()
            : undefined;
        await updateUserSubscriptionCancelState({
          userId: subObj.metadata?.userId || null,
          stripeCustomerId,
          email: subObj.metadata?.userEmail || null,
          provider: 'stripe',
          subscriptionId: subObj.id || null,
          cancelAtPeriodEnd: Boolean(subObj.cancel_at_period_end),
          ...(periodEndIso ? { planExpiresAt: periodEndIso } : {}),
        });
        return NextResponse.json({
          received: true,
          provider: 'stripe',
          eventType,
          cancelAtPeriodEnd: Boolean(subObj.cancel_at_period_end),
          status: subStatus,
        });
      }

      if (revokeTypes.has(eventType)) {
        const obj = (evt.data?.object || {}) as {
          id?: string;
          payment_intent?: string;
          charge?: string;
          invoice?: string;
          customer?: string | null;
          customer_email?: string;
          receipt_email?: string;
          billing_details?: { email?: string };
          metadata?: Record<string, string>;
          status?: string;
        };
        const stripeCustomerId = typeof obj.customer === 'string' ? obj.customer : null;
        const isDispute = eventType === 'charge.dispute.created';
        const isChargeEvent = eventType === 'charge.refunded' || isDispute;
        const chargeId =
          eventType === 'charge.refunded'
            ? obj.id || null
            : typeof obj.charge === 'string'
              ? obj.charge
              : null;
        const paymentIntentId =
          typeof obj.payment_intent === 'string' ? obj.payment_intent : null;
        const invoiceIdForLookup =
          (typeof obj.invoice === 'string' ? obj.invoice : null) ||
          chargeId ||
          paymentIntentId ||
          (eventType === 'customer.subscription.deleted' ? null : obj.id) ||
          obj.metadata?.reference ||
          null;

        const rev = await revokePaymentByInvoiceOrUser({
          provider: 'stripe',
          providerEventId: evt.id || null,
          userId: obj.metadata?.userId || null,
          stripeCustomerId,
          invoiceId: invoiceIdForLookup,
          paymentIntentId,
          chargeId,
          subscriptionId:
            eventType === 'customer.subscription.deleted' ? obj.id || null : null,
          email:
            obj.customer_email ||
            obj.receipt_email ||
            obj.billing_details?.email ||
            obj.metadata?.userEmail ||
            null,
          status: isDispute ? 'disputed' : 'refunded',
          reason: isDispute
            ? 'stripe_charge_dispute_created'
            : isChargeEvent
              ? 'stripe_charge_refunded'
              : `stripe_${eventType}`,
        });
        return NextResponse.json({
          received: true,
          revoked: rev.revoked,
          provider: 'stripe',
          eventType,
          userId: rev.userId,
        });
      }

      if (!paidTypes.has(eventType)) {
        return NextResponse.json({
          received: true,
          ignored: true,
          provider: 'stripe',
          eventType,
        });
      }

      const obj = (evt.data?.object || {}) as {
        id?: string;
        mode?: string;
        invoice?: string | null;
        subscription?: string | null;
        payment_intent?: string | null;
        charge?: string | null;
        client_reference_id?: string;
        customer?: string | null;
        customer_email?: string;
        customer_details?: { email?: string };
        payment_status?: string;
        amount_total?: number;
        amount_paid?: number;
        currency?: string;
        metadata?: Record<string, string>;
        subscription_details?: { metadata?: Record<string, string> };
        parent?: { subscription_details?: { metadata?: Record<string, string> } };
      };

      if (
        eventType === 'checkout.session.completed' &&
        typeof obj.payment_status === 'string' &&
        obj.payment_status !== 'paid' &&
        obj.payment_status !== 'no_payment_required'
      ) {
        return NextResponse.json({
          received: true,
          ignored: true,
          provider: 'stripe',
          eventType,
          reason: `unpaid_status:${obj.payment_status}`,
        });
      }

      const meta = {
        ...(obj.parent?.subscription_details?.metadata || {}),
        ...(obj.subscription_details?.metadata || {}),
        ...(obj.metadata || {}),
      };

      const isInvoiceEvent =
        eventType === 'invoice.paid' || eventType === 'invoice.payment_succeeded';
      const linkedInvoiceId =
        typeof obj.invoice === 'string' && obj.invoice ? obj.invoice : null;

      // Unify checkout.session.completed (mode=subscription) + invoice.paid + invoice.payment_succeeded
      // under ONE canonical invoice key (`stripe:inv:<in_...>`) so DB/cache never double-log.
      const canonicalInvoiceId = isInvoiceEvent
        ? obj.id || evt.id || `stripe_inv_${Date.now()}`
        : linkedInvoiceId || obj.id || evt.id || `stripe_cs_${Date.now()}`;
      const canonicalEventId =
        isInvoiceEvent || linkedInvoiceId
          ? `stripe:inv:${canonicalInvoiceId}`
          : `stripe:cs:${canonicalInvoiceId}`;

      const pending = await lookupPendingCheckout({
        invoiceId: obj.id || canonicalInvoiceId,
        reference: meta.reference,
      });
      const parsedRef = parsePipeReference(meta.reference);
      const planDef = resolveBillingPlan(
        meta.planId || parsedRef.planId || meta.targetPlan || pending?.planId,
        (meta.billingCycle as BillingInterval) || pending?.interval,
      );

      result = await fulfillPaymentWebhook({
        provider: 'stripe',
        providerEventId: canonicalEventId,
        invoiceId: canonicalInvoiceId,
        paymentIntentId:
          typeof obj.payment_intent === 'string' ? obj.payment_intent : null,
        chargeId: typeof obj.charge === 'string' ? obj.charge : null,
        subscriptionId:
          typeof obj.subscription === 'string' ? obj.subscription : null,
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : null,
        userId:
          obj.client_reference_id ||
          meta.userId ||
          parsedRef.userId ||
          pending?.userId ||
          null,
        email:
          obj.customer_email ||
          obj.customer_details?.email ||
          meta.userEmail ||
          parsedRef.email ||
          pending?.email ||
          null,
        planId: meta.planId || parsedRef.planId || planDef.id,
        targetPlan:
          (meta.targetPlan === 'lifetime' ? 'lifetime' : meta.targetPlan === 'pro' ? 'pro' : null) ||
          pending?.targetPlan ||
          planDef.targetPlan,
        interval:
          (meta.billingCycle as BillingInterval) ||
          pending?.interval ||
          planDef.interval,
        amountMinor:
          obj.amount_total ??
          obj.amount_paid ??
          pending?.amountMinor ??
          planDef.amountsMinor.USD,
        currency: normalizeCurrency(
          obj.currency || meta.currency || pending?.currency || 'USD',
        ),
        signatureStatus: 'verified_stripe',
        reference: meta.reference || pending?.reference || null,
      });
    } else if (provider === 'sandbox') {
      const sbx = parsed as SandboxWebhookPayload;
      if (sbx.status === 'refunded') {
        const rev = await revokePaymentByInvoiceOrUser({
          provider: 'sandbox',
          providerEventId: sbx.eventId || null,
          invoiceId: sbx.invoiceId,
          userId: sbx.userId,
          email: sbx.email,
          reason: 'sandbox_refunded',
        });
        return NextResponse.json({
          received: true,
          revoked: rev.revoked,
          provider: 'sandbox',
          status: sbx.status,
          invoiceId: sbx.invoiceId,
          userId: rev.userId,
        });
      }
      if (sbx.status !== 'paid' || sbx.threeDsStatus !== 'authenticated') {
        return NextResponse.json({
          received: true,
          ignored: true,
          provider: 'sandbox',
          status: sbx.status,
        });
      }

      const planDef = resolveBillingPlan(sbx.planId, sbx.interval);
      result = await fulfillPaymentWebhook({
        provider: 'sandbox',
        providerEventId: sbx.eventId || `sbx:${sbx.invoiceId}`,
        invoiceId: sbx.invoiceId,
        userId: sbx.userId,
        email: sbx.email,
        planId: sbx.planId || planDef.id,
        targetPlan: sbx.targetPlan || planDef.targetPlan,
        interval: sbx.interval || planDef.interval,
        amountMinor: sbx.amountMinor ?? planDef.amountsMinor.USD,
        currency: normalizeCurrency(sbx.currency),
        signatureStatus: 'verified_sandbox',
        reference: sbx.reference,
      });
    }

    if (!result) {
      return NextResponse.json(
        { error: 'Unhandled billing webhook event' },
        { status: 400 },
      );
    }

    return NextResponse.json({
      received: true,
      provider,
      idempotentDuplicate: result.idempotentDuplicate,
      alreadyProcessed: result.alreadyProcessed,
      paymentId: result.payment.id,
      userId: result.userId,
      email: result.email,
      plan: result.plan,
      planExpiresAt: result.planExpiresAt,
    });
  } catch (err) {
    if (err instanceof BillingDatabaseUnavailableError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          retryable: true,
        },
        { status: 503 },
      );
    }

    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Billing webhook processing failed',
      },
      { status: 500 },
    );
  }
}
