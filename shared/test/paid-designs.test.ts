// Unit tests of the paid extra AI designs' rules (step 47, T095; spec docs/spec/abonnement.md
// § 7). `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BILLING_STATES,
  confirmPriceText,
  DESIGN_MESSAGES,
  extraDesignRefusalOf,
  extraDesignsToBillLabel,
  formatDesignPrice,
  isDesignToBill,
  isExtraDesign,
  NO_EXTRA_DESIGNS,
} from '../src/index.js';

describe('paid extra AI designs (T095)', () => {
  it('allows an extra design never published, in the trial and with an active subscription only', () => {
    const allowed = BILLING_STATES.filter((state) => extraDesignRefusalOf(state) === null);
    assert.deepEqual(allowed, ['none', 'trial', 'active']);
    assert.equal(extraDesignRefusalOf('past_due'), 'past_due');
    assert.equal(extraDesignRefusalOf('canceled'), 'canceled');
    assert.equal(extraDesignRefusalOf('blocked'), 'blocked');
  });

  it('has a French message for each refusal', () => {
    for (const state of ['past_due', 'canceled', 'blocked', 'unavailable'] as const) {
      assert.ok(DESIGN_MESSAGES.extraRefused[state].length > 20);
    }
  });

  it('charges pending, invoiced and paid designs, never the free or beta ones', () => {
    assert.deepEqual(
      (['free', 'confirmed', 'pending', 'invoiced', 'paid'] as const).map(isExtraDesign),
      [false, false, true, true, true],
    );
    assert.deepEqual(
      (['free', 'confirmed', 'pending', 'invoiced', 'paid'] as const).map(isDesignToBill),
      [false, false, true, true, false],
    );
  });

  it('formats the price the French way, from Stripe’s amount and currency', () => {
    assert.equal(formatDesignPrice(100, 'eur'), '1,00\u00a0€');
    assert.equal(formatDesignPrice(1250, 'EUR'), '12,50\u00a0€');
    assert.equal(
      confirmPriceText({ amountCents: 100, currency: 'eur' }),
      '1,00\u00a0€ ajouté à votre prochaine facture.',
    );
  });

  it('labels the designs to bill: « 3 × 1,00 € », a total when the prices differ, nothing when none', () => {
    assert.equal(extraDesignsToBillLabel(NO_EXTRA_DESIGNS), null);
    const same = {
      ...NO_EXTRA_DESIGNS,
      toBill: 3,
      toBillCents: 300,
      unitAmountCents: 100,
      currency: 'eur',
    };
    assert.equal(
      extraDesignsToBillLabel(same),
      'Designs IA à facturer\u00a0: 3\u00a0×\u00a01,00\u00a0€',
    );
    assert.equal(
      extraDesignsToBillLabel({ ...same, toBillCents: 250 }),
      'Designs IA à facturer\u00a0: 3 (2,50\u00a0€)',
    );
  });
});
