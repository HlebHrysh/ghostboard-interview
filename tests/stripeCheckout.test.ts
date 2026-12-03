import { describe, it, expect } from "vitest";
import { BILLING_PLANS, FREE_TIER_QUOTAS } from "@/lib/billing/plans";
import { FREE_TRIAL_QUESTIONS, can } from "@/lib/plans";

describe("Unified Billing Plans & Pricing Matrix", () => {
  it("keeps free trial limits aligned between src/lib/plans.ts and src/lib/billing/plans.ts", () => {
    expect(FREE_TRIAL_QUESTIONS).toBe(5);
    expect(FREE_TIER_QUOTAS.aiAnswers).toBe(FREE_TRIAL_QUESTIONS);
    expect(can("free", "copilot_text")).toBe(true);
    expect(can("free", "unlimited_questions")).toBe(false);
  });

  it("enforces canonical pricing for pro monthly ($15), pro annual ($12/mo), and lifetime ($79) with UAH equivalents", () => {
    expect(BILLING_PLANS.pro_monthly.amountsMinor.USD).toBe(1500);
    expect(BILLING_PLANS.pro_monthly.amountsMinor.UAH).toBe(59900);
    expect(BILLING_PLANS.pro_monthly.interval).toBe("monthly");

    expect(BILLING_PLANS.pro_annual.amountsMinor.USD).toBe(14400);
    expect(BILLING_PLANS.pro_annual.monthlyEquivalentMinor.USD).toBe(1200);
    expect(BILLING_PLANS.pro_annual.amountsMinor.UAH).toBe(574800);
    expect(BILLING_PLANS.pro_annual.monthlyEquivalentMinor.UAH).toBe(47900);
    expect(BILLING_PLANS.pro_annual.discountPercent).toBe(20);
    expect(BILLING_PLANS.pro_annual.interval).toBe("annual");

    expect(BILLING_PLANS.lifetime.amountsMinor.USD).toBe(7900);
    expect(BILLING_PLANS.lifetime.amountsMinor.UAH).toBe(319000);
    expect(BILLING_PLANS.lifetime.interval).toBe("one_time");
  });
});
