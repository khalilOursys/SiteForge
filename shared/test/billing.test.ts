// Unit tests of the subscription billing rules (step 45, T091–T093; spec docs/spec/abonnement.md
// § 3). `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  billingAlertOf,
  billingHasPortal,
  billingNeedsCheckout,
  canExtendTrial,
  extendedTrialEnd,
  isBillingInterval,
  isSiteBlocked,
  PAYMENT_FORM_MESSAGES,
  paymentFailureMessage,
  siteBillingState,
  TRIAL_DAYS,
  trialEndOf,
  trialKeyOf,
  type SiteBillingRow,
} from '../src/billing.js';
import { publicSiteStatusPage } from '../src/publish.js';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const later = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

const ALL_STATES = ['none', 'trial', 'active', 'past_due', 'canceled', 'blocked'] as const;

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
    assert.deepEqual(ALL_STATES.filter(billingNeedsCheckout), ['trial', 'blocked']);
    assert.deepEqual(ALL_STATES.filter(billingHasPortal), ['active', 'past_due', 'canceled']);
  });

  it('warns in the last day of the trial, when a payment failed and when blocked', () => {
    const alertOf = (state: (typeof ALL_STATES)[number], hours: number) =>
      billingAlertOf({ state, trialEndsAt: later(hours).toISOString() }, NOW);
    assert.equal(alertOf('trial', 25), null);
    assert.equal(alertOf('trial', 24), 'trial-ending');
    assert.equal(alertOf('trial', 1), 'trial-ending');
    // The page stayed open past the trial's end.
    assert.equal(alertOf('trial', 0), 'blocked');
    assert.equal(alertOf('blocked', -1), 'blocked');
    assert.equal(alertOf('past_due', -100), 'past-due');
    assert.equal(alertOf('active', -1), null);
    assert.equal(alertOf('canceled', -1), null);
    assert.equal(billingAlertOf({ state: 'none', trialEndsAt: null }, NOW), null);
    assert.equal(billingAlertOf(null, NOW), null);
  });

  it('extends a trial from now, or from its current end if that is later', () => {
    assert.deepEqual(extendedTrialEnd(later(-72), 3, NOW), later(72));
    assert.deepEqual(extendedTrialEnd(later(24), 3, NOW), later(96));
    assert.deepEqual(ALL_STATES.filter(canExtendTrial), ['trial', 'blocked']);
  });

  it('shows visitors of a blocked site a neutral page with the owner’s link', () => {
    const html = publicSiteStatusPage('suspended', 'http://localhost:3000/?site=a&b="><script>');
    assert.match(html, /<h1>Ce site est momentanément indisponible<\/h1>/);
    assert.match(html, /Vous êtes le propriétaire \? <a href="[^"<>]+">Réactiver le site<\/a>/);
    assert.match(html, /<meta name="robots" content="noindex" \/>/);
    assert.doesNotMatch(html, /abonnement|pay[ée]|<script/i);
    assert.doesNotMatch(publicSiteStatusPage('not-found'), /propriétaire/);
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

describe('payment form messages (step 50, T100)', () => {
  it('turns Stripe decline codes into French messages', () => {
    assert.equal(
      paymentFailureMessage('insufficient_funds'),
      PAYMENT_FORM_MESSAGES.insufficientFunds,
    );
    assert.equal(paymentFailureMessage('expired_card'), PAYMENT_FORM_MESSAGES.expiredCard);
    assert.equal(paymentFailureMessage('incorrect_cvc'), PAYMENT_FORM_MESSAGES.incorrectCvc);
    assert.equal(paymentFailureMessage('generic_decline'), PAYMENT_FORM_MESSAGES.declined);
    assert.equal(paymentFailureMessage('card_declined'), PAYMENT_FORM_MESSAGES.declined);
  });

  it('reads a failure without a decline code as a failed 3-D Secure check', () => {
    assert.equal(paymentFailureMessage(null), PAYMENT_FORM_MESSAGES.authentication);
    assert.equal(paymentFailureMessage(undefined), PAYMENT_FORM_MESSAGES.authentication);
  });
});
