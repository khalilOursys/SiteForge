import { randomUUID } from 'node:crypto';
import type {
  ConnectedAccountState,
  ShopCheckoutInput,
  ShopCheckoutState,
} from '../src/shop-payments/shop-payments.gateway';

/**
 * Stripe Connect without the network (step 28): the shops' accounts and Checkout sessions,
 * scripted by the tests, in place of `ShopPaymentsGateway`. The Connect webhook's signatures stay
 * real (`ShopPaymentsWebhookVerifier` isn't replaced).
 */
export class FakeShopGateway {
  configured = true;
  accounts = 0;
  checkouts: ShopCheckoutInput[] = [];
  failCheckout = false;
  /** What `checkoutState()` / `expireCheckout()` answer, per session id. */
  states = new Map<string, Partial<ShopCheckoutState>>();

  isConfigured() {
    return this.configured;
  }
  createAccount() {
    this.accounts++;
    return Promise.resolve(`acct_fake_${randomUUID().slice(0, 8)}`);
  }
  onboardingLink(accountId: string, refreshUrl: string, returnUrl: string) {
    return Promise.resolve(
      `https://connect.stripe.test/${accountId}?r=${encodeURIComponent(refreshUrl)}&b=${encodeURIComponent(returnUrl)}`,
    );
  }
  /** What `accountState()` answers (`account.updated` re-reads it). */
  account: ConnectedAccountState = {
    chargesEnabled: true,
    payoutsEnabled: false,
    detailsSubmitted: true,
  };
  accountReads = 0;
  /** `accountState()` fails (Stripe down). */
  failAccountRead = false;
  accountState() {
    this.accountReads++;
    if (this.failAccountRead) return Promise.reject(new Error('Stripe down'));
    return Promise.resolve({ ...this.account });
  }
  createCheckout(input: ShopCheckoutInput) {
    if (this.failCheckout) return Promise.reject(new Error('Stripe down'));
    this.checkouts.push(input);
    const id = `cs_test_${randomUUID().replace(/-/g, '')}`;
    return Promise.resolve({
      id,
      url: `https://checkout.stripe.test/${id}`,
      expiresAt: input.expiresAt,
    });
  }
  private state(id: string): ShopCheckoutState {
    return {
      id,
      status: 'open',
      paid: false,
      paymentIntentId: null,
      orderId: null,
      ...this.states.get(id),
    };
  }
  checkoutState(_account: string, id: string) {
    return Promise.resolve(this.state(id));
  }
  expireCheckout(_account: string, id: string) {
    const current = this.state(id);
    if (current.status !== 'open') return Promise.resolve(current);
    this.states.set(id, { ...current, status: 'expired' });
    return Promise.resolve(this.state(id));
  }
}
