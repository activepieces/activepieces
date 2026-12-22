import { expect, test } from '../../../fixtures/list-response';
import { TemplateGalleryPage } from '../../../pages/template-gallery.page';

test.describe('Template gallery', { tag: ['@feature:template-gallery', '@surface'] }, () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('home shows the template gallery below the chat and scrolls between them', async ({ page }) => {
    const gallery = new TemplateGalleryPage(page);
    await gallery.enableChat();
    await gallery.fakeTemplates([LEADS, INVOICES]);
    await gallery.visit();

    await expect(gallery.homeLink()).toHaveAttribute('aria-current', 'page');
    await expect(gallery.composer()).toBeInViewport();
    await expect(gallery.peek()).toBeInViewport();

    await gallery.browseAll();
    await expect(gallery.card(LEADS.name)).toBeInViewport({ ratio: 1 });
    await expect(gallery.composer()).not.toBeInViewport();

    await gallery.backToChat();
    await expect(gallery.composer()).toBeInViewport({ ratio: 1 });
    await expect(page).toHaveURL((url) => url.pathname === '/chat');
  });

  test('searching and picking a category filters the template gallery', async ({ page }) => {
    const gallery = new TemplateGalleryPage(page);
    await gallery.enableChat();
    await gallery.fakeTemplates([LEADS, INVOICES]);
    await gallery.visit();
    await gallery.browseAll();
    await expect(gallery.cards()).toHaveCount(2);

    await gallery.search('overdue');
    await expect(gallery.cards()).toHaveCount(1);
    await expect(gallery.card(INVOICES.name)).toBeVisible();

    await gallery.search('');
    await gallery.pickCategory(LEADS.category);
    await expect(gallery.cards()).toHaveCount(1);
    await expect(gallery.card(LEADS.name)).toBeVisible();
  });

  test('asking chat about a template starts a chat with its setup prompt', async ({ page }) => {
    const gallery = new TemplateGalleryPage(page);
    await gallery.enableChat();
    await gallery.fakeTemplates([LEADS, INVOICES]);
    await gallery.visit();
    await gallery.browseAll();
    await expect(gallery.card(LEADS.name)).toBeInViewport({ ratio: 1 });

    const message = gallery.waitForChatMessage();
    await gallery.card(LEADS.name).hover();
    await gallery.askChatAbout(LEADS.name);

    expect((await message).postDataJSON()).toMatchObject({
      content: `Help me set up the "${LEADS.name}" template. ${LEADS.summary}`,
    });
    await expect(gallery.composer()).toBeInViewport({ ratio: 1 });
  });

  test('a template search with no matches offers to ask chat', async ({ page }) => {
    const gallery = new TemplateGalleryPage(page);
    await gallery.enableChat();
    await gallery.fakeTemplates([LEADS, INVOICES]);
    await gallery.visit();
    await gallery.browseAll();

    await gallery.search('zebra parade');
    await expect(gallery.noMatches('zebra parade')).toBeVisible();
    const message = gallery.waitForChatMessage();
    await gallery.askChatToBuildIt();

    expect((await message).postDataJSON()).toMatchObject({ content: 'Build me a workflow for: zebra parade' });
  });

  test('a failed template list shows the error state in the gallery', async ({ page, listResponse }) => {
    const gallery = new TemplateGalleryPage(page);
    await gallery.enableChat();
    const restore = await listResponse.fail({ resource: 'templates' });
    await gallery.visit();
    await gallery.browseAll();

    await expect(gallery.errorState()).toBeVisible({ timeout: listResponse.ERROR_STATE_TIMEOUT_MS });
    await restore();
    await gallery.fakeTemplates([LEADS]);
    await gallery.retryAfterError();
    await expect(gallery.card(LEADS.name)).toBeVisible();
    await expect(gallery.errorState()).toBeHidden();
  });
});

const LEADS = { name: 'E2E Welcome new leads', summary: 'Greets every new lead by email.', category: 'Sales' };
const INVOICES = { name: 'E2E Chase late invoices', summary: 'Reminds clients about overdue bills.', category: 'Finance' };
