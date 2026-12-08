// Unit tests of the shop customer accounts' rules and schemas (step 38, T080): French phone
// numbers and postcodes, sign-up consent, password rules. `npm test -w shared`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  customerAddressSchema,
  customerDetailsSchema,
  customerLoginSchema,
  customerPasswordSchema,
  customerSignupSchema,
} from '../src/customer.js';
import {
  CUSTOMER_MESSAGES,
  SHOP_PRIVACY_VERSION,
  customerAddressErrors,
  customerDetailsErrors,
  customerLoginErrors,
  customerPasswordErrors,
  customerSignupErrors,
  isFrenchPostalCode,
  normalizeFrenchPhone,
  safeReturnPath,
} from '../src/customer-rules.js';

const signup = {
  firstName: ' Claire ',
  lastName: 'Morvan',
  email: ' Claire@Exemple.FR ',
  phone: '+33 6 12 34 56 78',
  password: 'motdepasse',
  acceptPrivacy: true,
  privacyVersion: SHOP_PRIVACY_VERSION,
};

function messages(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.success ? [] : (result.error?.issues.map((issue) => issue.message) ?? []);
}

describe('French phone numbers and postcodes (T080)', () => {
  it('stores a French number as « 06 12 34 56 78 », whatever the input format', () => {
    for (const raw of [
      '0612345678',
      '06 12 34 56 78',
      '06.12.34.56.78',
      '06-12-34-56-78',
      '+33612345678',
      '+33 (0)6 12 34 56 78',
      '0033 6 12 34 56 78',
    ]) {
      assert.equal(normalizeFrenchPhone(raw), '06 12 34 56 78', raw);
    }
    assert.equal(normalizeFrenchPhone('01 42 00 00 00'), '01 42 00 00 00');
    assert.equal(normalizeFrenchPhone('09 70 00 00 00'), '09 70 00 00 00');
  });

  it('refuses numbers that are not French (Tunisia included)', () => {
    for (const raw of ['', '00 12 34 56 78', '0612', '+216 20 123 456', '+44 7700 900123', 'abc']) {
      assert.equal(normalizeFrenchPhone(raw), null, raw);
    }
  });

  it('accepts the five-digit French postcodes, overseas and Corsica included', () => {
    for (const code of ['75011', '01000', '20000', '97400', '98000', '75 011']) {
      assert.ok(isFrenchPostalCode(code), code);
    }
    for (const code of ['00100', '99000', '7501', '750111', 'ABCDE', '2A000', '']) {
      assert.ok(!isFrenchPostalCode(code), code);
    }
  });
});

describe('customer schemas (T080)', () => {
  it('normalizes a sign-up: trimmed names, lowercased e-mail, formatted phone', () => {
    const parsed = customerSignupSchema.parse(signup);
    assert.equal(parsed.firstName, 'Claire');
    assert.equal(parsed.email, 'claire@exemple.fr');
    assert.equal(parsed.phone, '06 12 34 56 78');
    assert.equal(parsed.password, 'motdepasse');
  });

  it('requires the privacy consent and the current policy version', () => {
    assert.deepEqual(
      messages(customerSignupSchema.safeParse({ ...signup, acceptPrivacy: false })),
      [CUSTOMER_MESSAGES.privacyRequired],
    );
    assert.deepEqual(
      messages(customerSignupSchema.safeParse({ ...signup, privacyVersion: '2020-01-01' })),
      [CUSTOMER_MESSAGES.privacyOutdated],
    );
  });

  it('gives one French message per wrong field', () => {
    const result = customerSignupSchema.safeParse({
      firstName: ' ',
      lastName: '',
      email: 'pas-un-email',
      phone: '+216 20 123 456',
      password: 'court',
      acceptPrivacy: true,
      privacyVersion: SHOP_PRIVACY_VERSION,
    });
    assert.deepEqual(messages(result), [
      CUSTOMER_MESSAGES.firstNameRequired,
      CUSTOMER_MESSAGES.lastNameRequired,
      CUSTOMER_MESSAGES.emailInvalid,
      CUSTOMER_MESSAGES.phoneInvalid,
      CUSTOMER_MESSAGES.passwordTooShort,
    ]);
    assert.deepEqual(
      messages(customerSignupSchema.safeParse({ ...signup, password: 'x'.repeat(129) })),
      [CUSTOMER_MESSAGES.passwordTooLong],
    );
  });

  it('never trims a password to check, and requires one', () => {
    assert.equal(
      customerLoginSchema.parse({ email: 'a@b.fr', password: ' secret ' }).password,
      ' secret ',
    );
    assert.deepEqual(messages(customerLoginSchema.safeParse({ email: 'a@b.fr', password: '' })), [
      CUSTOMER_MESSAGES.passwordRequired,
    ]);
  });

  it('checks the delivery address and strips the postcode spaces', () => {
    assert.deepEqual(
      customerAddressSchema.parse({
        address: ' 3 rue des Lilas ',
        postalCode: '75 011',
        city: 'Paris',
      }),
      { address: '3 rue des Lilas', postalCode: '75011', city: 'Paris' },
    );
    assert.deepEqual(
      messages(customerAddressSchema.safeParse({ address: '', postalCode: '1000', city: '' })),
      [
        CUSTOMER_MESSAGES.addressRequired,
        CUSTOMER_MESSAGES.postalCodeInvalid,
        CUSTOMER_MESSAGES.cityRequired,
      ],
    );
  });

  it('takes the details with an optional current password', () => {
    const { currentPassword, ...details } = customerDetailsSchema.parse({
      firstName: 'Claire',
      lastName: 'Morvan',
      email: 'CLAIRE@exemple.fr',
      phone: '0612345678',
    });
    assert.equal(currentPassword, undefined);
    assert.deepEqual(details, {
      firstName: 'Claire',
      lastName: 'Morvan',
      email: 'claire@exemple.fr',
      phone: '06 12 34 56 78',
    });
  });

  it('refuses a new password equal to the current one', () => {
    assert.deepEqual(
      messages(
        customerPasswordSchema.safeParse({
          currentPassword: 'motdepasse',
          newPassword: 'motdepasse',
        }),
      ),
      [CUSTOMER_MESSAGES.newPasswordSame],
    );
    assert.ok(
      customerPasswordSchema.safeParse({
        currentPassword: 'Ab3kq9Zt7Hm2',
        newPassword: 'nouveau-mdp',
      }).success,
    );
  });
});

describe('the account pages’ browser checks (part L)', () => {
  const fields = (errors: { field: string }[]) => errors.map((e) => e.field);

  it('checks the login form', () => {
    assert.deepEqual(customerLoginErrors({ email: 'claire@exemple.fr', password: 'x' }), []);
    assert.deepEqual(fields(customerLoginErrors({ email: 'claire', password: '' })), [
      'email',
      'password',
    ]);
  });

  it('checks the sign-up form like the API', () => {
    const ok = {
      firstName: 'Claire',
      lastName: 'Martin',
      email: 'claire@exemple.fr',
      phone: '06 12 34 56 78',
      password: 'motdepasse',
      acceptPrivacy: true,
    };
    assert.deepEqual(customerSignupErrors(ok), []);
    const errors = customerSignupErrors({
      firstName: ' ',
      lastName: 'x'.repeat(61),
      email: 'a@b',
      phone: '+216 98 123 456',
      password: 'court',
      acceptPrivacy: false,
    });
    assert.deepEqual(fields(errors), [
      'firstName',
      'lastName',
      'email',
      'phone',
      'password',
      'acceptPrivacy',
    ]);
    assert.equal(errors[3].message, CUSTOMER_MESSAGES.phoneInvalid);
    assert.equal(errors[5].message, CUSTOMER_MESSAGES.privacyRequired);
  });

  it('checks the password change, address and details forms', () => {
    assert.deepEqual(
      fields(
        customerPasswordErrors({ currentPassword: 'temporaire1', newPassword: 'temporaire1' }),
      ),
      ['newPassword'],
    );
    assert.deepEqual(
      customerPasswordErrors({ currentPassword: 'a', newPassword: 'nouveau-mdp' }),
      [],
    );
    assert.deepEqual(
      customerAddressErrors({ address: '3 rue des Lilas', postalCode: '75 011', city: 'Paris' }),
      [],
    );
    assert.deepEqual(
      fields(customerAddressErrors({ address: '', postalCode: '99000', city: '' })),
      ['address', 'postalCode', 'city'],
    );
    const details = {
      firstName: 'Claire',
      lastName: 'Martin',
      email: 'Claire@Exemple.fr',
      phone: '0612345678',
      currentPassword: '',
    };
    assert.deepEqual(customerDetailsErrors(details, 'claire@exemple.fr'), []);
    assert.deepEqual(
      fields(customerDetailsErrors({ ...details, email: 'autre@exemple.fr' }, 'claire@exemple.fr')),
      ['currentPassword'],
    );
  });

  it('only goes back to a path of the site itself', () => {
    assert.equal(safeReturnPath('/commande'), '/commande');
    assert.equal(safeReturnPath('/boutique?q=lin'), '/boutique?q=lin');
    for (const bad of [
      null,
      '',
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '/connexion',
      '/connexion?retour=/x',
      '/a b',
    ]) {
      assert.equal(safeReturnPath(bad), '/compte', String(bad));
    }
    assert.equal(safeReturnPath('//x', '/'), '/');
  });
});
