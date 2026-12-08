import { NextRequest } from "next/server";
import { describe, it, expect, beforeEach } from "vitest";
import { BILLING_PLANS, FREE_TIER_QUOTAS } from "@/lib/billing/plans";
import { FREE_TRIAL_QUESTIONS, can } from "@/lib/plans";
import { POST as billingCheckoutPost } from "@/app/api/billing/checkout/route";
import { resetRateLimits } from "@/lib/rateLimit";

describe("Unified Billing Plans & Pricing Matrix", () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it("keeps free trial limits aligned between src/lib/plans.ts and src/lib/billing/plans.ts", () => {
    expect(FREE_TRIAL_QUESTIONS).toBe(5);
    expect(FREE_TIER_QUOTAS.aiAnswers).toBe(FREE_TRIAL_QUESTIONS);
    expect(can("free", "copilot_text")).toBe(true);
    expect(can("free", "unlimited_questions")).toBe(false);
  });

  it("enforces unit-economics pricing for sprint_7d ($19), pro_monthly ($29), pro_annual ($199), and lifetime ($249)", () => {
    expect(BILLING_PLANS.sprint_7d.targetPlan).toBe("pro");
    expect(BILLING_PLANS.sprint_7d.interval).toBe("one_time");
    expect(BILLING_PLANS.sprint_7d.durationDays).toBe(7);
    expect(BILLING_PLANS.sprint_7d.amountsMinor).toEqual({
      USD: 1900,
      UAH: 79000,
      EUR: 1800,
    });

    expect(BILLING_PLANS.pro_monthly.targetPlan).toBe("pro");
    expect(BILLING_PLANS.pro_monthly.interval).toBe("monthly");
    expect(BILLING_PLANS.pro_monthly.durationDays).toBe(30);
    expect(BILLING_PLANS.pro_monthly.amountsMinor).toEqual({
      USD: 2900,
      UAH: 99000,
      EUR: 2700,
    });

    expect(BILLING_PLANS.pro_annual.targetPlan).toBe("pro");
    expect(BILLING_PLANS.pro_annual.interval).toBe("annual");
    expect(BILLING_PLANS.pro_annual.durationDays).toBe(365);
    expect(BILLING_PLANS.pro_annual.discountPercent).toBe(43);
    expect(BILLING_PLANS.pro_annual.amountsMinor).toEqual({
      USD: 19900,
      UAH: 699000,
      EUR: 18900,
    });

    expect(BILLING_PLANS.lifetime.targetPlan).toBe("lifetime");
    expect(BILLING_PLANS.lifetime.interval).toBe("one_time");
    expect(BILLING_PLANS.lifetime.durationDays).toBeNull();
    expect(BILLING_PLANS.lifetime.amountsMinor).toEqual({
      USD: 24900,
      UAH: 999000,
      EUR: 22900,
    });
    expect(BILLING_PLANS.lifetime.amountsMinor.USD).toBeGreaterThan(
      BILLING_PLANS.pro_annual.amountsMinor.USD
    );
  });

  it("requires authentication on POST /api/billing/checkout (no guest checkout bypass)", async () => {
    const req = new NextRequest("http://localhost:3000/api/billing/checkout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "cf-connecting-ip": "198.51.100.71",
      },
      body: JSON.stringify({ planId: "pro_monthly", currency: "USD" }),
    });
    const res = await billingCheckoutPost(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.code).toBe("AUTH_REQUIRED");
  });
});
