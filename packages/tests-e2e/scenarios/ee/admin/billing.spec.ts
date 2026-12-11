import { expect, test } from '../../../fixtures';
import { BillingPage } from '../../../pages/billing.page';

test.describe('Billing', { tag: ['@feature:billing', '@surface'] }, () => {
  test('the billing page shows the plan and the credit balance', async ({ page }) => {
    const billingPage = new BillingPage(page);
    const info = await billingPage.open();

    expect(info.billingUnavailable, 'The server could not read the plan from Autumn').toBe(false);
    expect(info.autumnPlanName, 'Autumn returned no plan name').not.toBeNull();
    await billingPage.expectPlanAndCredits(info);
  });

  test('the credits meter in the rail shows the same balance', async ({ page, session }) => {
    const billingPage = new BillingPage(page);
    const info = await billingPage.open();

    await billingPage.openProject(session.projectId);
    await billingPage.expectRailCredits(info);
  });
});
