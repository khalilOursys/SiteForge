// Unit tests of the subscription billing rules (step 45, T091–T093; spec docs/spec/abonnement.md
// § 3). `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  billingHasPortal,
  billingNeedsCheckout,
  isBillingInterval,
  isSiteBlocked,
  siteBillingState,
  TRIAL_DAYS,
  trialEndOf,
  trialKeyOf,
  type SiteBillingRow,
} from '../src/billing.js';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const later = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

function row(patch: Partial<SiteBillingRow> = {}): SiteBillingRow {
  return {
    trialEndsAt: later(24),
    providerStatus: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    ...patch,
  };
}

describe('subscription billing states (T091–T093)', () => {
  it('starts a 2-day trial from the first publication', () => {
    assert.equal(TRIAL_DAYS, 2);
    assert.equal(trialEndOf(NOW).toISOString(), '2026-12-16T12:00:00.000Z');
  });

  it('is `none` for a site never published', () => {
    assert.equal(siteBillingState(null, NOW), 'none');
    assert.equal(siteBillingState(row({ trialEndsAt: null }), NOW), 'none');
  });

  it('is `trial` until the trial ends, then `blocked` without a payment', () => {
    assert.equal(siteBillingState(row(), NOW), 'trial');
    assert.equal(siteBillingState(row({ trialEndsAt: later(-1) }), NOW), 'blocked');
    // The very end of the trial already blocks.
    assert.equal(siteBillingState(row({ trialEndsAt: NOW }), NOW), 'blocked');
    assert.equal(isSiteBlocked(row({ trialEndsAt: later(-1).toISOString() }), NOW), true);
    assert.equal(isSiteBlocked(row(), NOW), false);
  });

  it('is `active` with a running subscription, even after the trial', () => {
    const paid = row({
      trialEndsAt: later(-100),
      providerStatus: 'active',
      currentPeriodEnd: later(700),
    });
    assert.equal(siteBillingState(paid, NOW), 'active');
    assert.equal(siteBillingState({ ...paid, providerStatus: 'trialing' }, NOW), 'active');
    // A missed renewal webhook doesn't block a running subscription.
    assert.equal(siteBillingState({ ...paid, currentPeriodEnd: later(-5) }, NOW), 'active');
  });

  it('is `past_due` while Stripe retries a failed renewal', () => {
    const failed = row({
      trialEndsAt: later(-100),
      providerStatus: 'past_due',
      currentPeriodEnd: later(-1),
    });
    assert.equal(siteBillingState(failed, NOW), 'past_due');
    assert.equal(isSiteBlocked(failed, NOW), false);
  });

  it('is `canceled` until the paid period ends, then `blocked`', () => {
    const canceled = row({
      trialEndsAt: later(-100),
      providerStatus: 'active',
      currentPeriodEnd: later(48),
      cancelAtPeriodEnd: true,
    });
    assert.equal(siteBillingState(canceled, NOW), 'canceled');
    assert.equal(siteBillingState({ ...canceled, currentPeriodEnd: later(-1) }, NOW), 'blocked');
    assert.equal(siteBillingState({ ...canceled, providerStatus: 'canceled' }, NOW), 'blocked');
  });

  it('blocks a subscription that ended unpaid, unless the trial still runs', () => {
    for (const status of ['canceled', 'unpaid', 'incomplete_expired', 'incomplete', 'paused']) {
      assert.equal(
        siteBillingState(row({ trialEndsAt: later(-1), providerStatus: status }), NOW),
        'blocked',
        status,
      );
      assert.equal(siteBillingState(row({ providerStatus: status }), NOW), 'trial', status);
    }
  });

  it('opens Checkout in trial and blocked, the portal while a subscription runs', () => {
    const states = ['none', 'trial', 'active', 'past_due', 'canceled', 'blocked'] as const;
    assert.deepEqual(states.filter(billingNeedsCheckout), ['trial', 'blocked']);
    assert.deepEqual(states.filter(billingHasPortal), ['active', 'past_due', 'canceled']);
  });

  it('keys the trial on the normalised business name', () => {
    assert.equal(trialKeyOf('  Boulangerie   Lefèvre '), 'boulangerie lefevre');
    assert.equal(trialKeyOf('BOULANGERIE LEFEVRE'), trialKeyOf('Boulangerie Lefèvre'));
    assert.notEqual(trialKeyOf('Boulangerie Martin'), trialKeyOf('Boulangerie Lefèvre'));
  });

  it('accepts only the month and year intervals', () => {
    assert.equal(isBillingInterval('month'), true);
    assert.equal(isBillingInterval('year'), true);
    assert.equal(isBillingInterval('week'), false);
    assert.equal(isBillingInterval(undefined), false);
  });
});
