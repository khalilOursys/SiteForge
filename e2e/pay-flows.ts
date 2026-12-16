import path from 'node:path';
import {
  expect,
  type FrameLocator,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { PAYMENT_FORM_MESSAGES } from '@siteforge/shared';

// Helpers of step 50's payment modal (T100), for pay-modal.spec.ts and billing-payment.spec.ts.

/** Each test's own client address on our API only (Stripe's requests keep their headers). */
export async function ownApiAddress(page: Page, network: number, project: string): Promise<void> {
  await page.route('**/api/**', (route) =>
    route.continue({
      headers: {
        ...route.request().headers(),
        'x-forwarded-for': `10.${network}.${project.length}.${Date.now() % 250}`,
      },
    }),
  );
}

/** Stripe's Payment Element inside the modal. */
export function cardFields(dialog: Locator): FrameLocator {
  return dialog.frameLocator('iframe[name^="__privateStripeFrame"]').first();
}

/** Types a test card into Stripe's fields (expiry 12/34, CVC 123; the country is France). */
export async function fillCard(dialog: Locator, number: string): Promise<void> {
  const form = cardFields(dialog);
  const cardNumber = form.getByRole('textbox', { name: /Numéro de carte/ });
  await expect(cardNumber).toBeVisible({ timeout: 60_000 });
  await cardNumber.fill(number);
  await form.getByRole('textbox', { name: /Date d.expiration/ }).fill('12 / 34');
  await form.getByRole('textbox', { name: /Code de sécurité|CVC/ }).fill('123');
  const country = form.getByRole('combobox', { name: 'Pays' });
  if (await country.count()) await country.selectOption({ label: 'France' });
}

/**
 * The modal as the client sees it (the viewport only): a full-page capture stretches the viewport,
 * and Stripe's iframe is caught resizing.
 */
export async function modalShot(page: Page, testInfo: TestInfo, screen: string): Promise<void> {
  await page.waitForTimeout(500);
  await page.screenshot({
    path: path.join(
      import.meta.dirname,
      '.output',
      'screens',
      testInfo.project.name,
      `${screen}-ecran.png`,
    ),
  });
}

/** The payment modal. */
export function paymentDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: PAYMENT_FORM_MESSAGES.title });
}

/**
 * Answers Stripe's 3-D Secure test page (opened by Stripe over the modal, in nested frames):
 * « Complete » or « Fail ».
 */
export async function answer3ds(page: Page, complete: boolean): Promise<void> {
  const button = complete ? '#test-source-authorize-3ds' : '#test-source-fail-3ds';
  const frameWith = async () => {
    for (const frame of page.frames()) {
      if (
        await frame
          .locator(button)
          .count()
          .catch(() => 0)
      )
        return frame;
    }
    return null;
  };
  await expect.poll(async () => Boolean(await frameWith()), { timeout: 60_000 }).toBe(true);
  // At 375 px a real click on Stripe's nested frames can land nowhere (as on the hosted page in
  // step 45): the click event is dispatched on the button itself.
  const target = (await frameWith())!.locator(button);
  await expect(target).toBeEnabled();
  await target.dispatchEvent('click');
}
