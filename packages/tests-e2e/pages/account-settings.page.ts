import { expect, Locator, Request } from '@playwright/test';
import { BasePage } from './base';

export class AccountSettingsPage extends BasePage {
  url = '/account-settings';

  async openFromUserMenu(): Promise<void> {
    await this.page.goto('/');
    await this.page.getByTestId('sidebar-user-menu').click();
    await this.page.getByRole('menuitem', { name: 'Account Settings', exact: true }).click();
    await expect(this.page).toHaveURL(/\/account-settings$/);
    await expect(this.page.getByRole('heading', { name: 'Account Settings', exact: true })).toBeVisible();
  }

  detailsCard(): Locator {
    return this.page.getByTestId('account-details-card');
  }

  editNameButton(): Locator {
    return this.detailsCard().getByRole('button', { name: 'Edit name', exact: true });
  }

  changeEmailButton(): Locator {
    return this.detailsCard().getByTestId('change-email-button');
  }

  nameEditor(): Locator {
    return this.page.getByTestId('account-name-editor');
  }

  saveNameButton(): Locator {
    return this.nameEditor().getByRole('button', { name: 'Save', exact: true });
  }

  async typeName({ firstName, lastName }: { firstName: string; lastName: string }): Promise<void> {
    await this.editNameButton().click();
    await this.nameEditor().getByLabel('First name', { exact: true }).fill(firstName);
    await this.nameEditor().getByLabel('Last name', { exact: true }).fill(lastName);
  }

  async editName({ firstName, lastName }: { firstName: string; lastName: string }): Promise<void> {
    await this.typeName({ firstName, lastName });
    const saved = this.page.waitForResponse((response) => isNameSave(response.request()));
    await this.saveNameButton().click();
    const response = await saved;
    expect(response.ok(), `Saving the name failed with ${response.status()}: ${await response.text()}`).toBe(true);
    await expect(this.nameEditor()).toBeHidden();
  }

  async expectName({ fullName }: { fullName: string }): Promise<void> {
    await expect(this.detailsCard().getByText(fullName, { exact: true })).toBeVisible();
  }

  async expectEmail({ email }: { email: string }): Promise<void> {
    await expect(this.detailsCard().getByText(email, { exact: true })).toBeVisible();
  }

  countRequests({ matches }: { matches: (request: Request) => boolean }): () => number {
    const seen: Request[] = [];
    this.page.on('request', (request) => {
      if (matches(request)) {
        seen.push(request);
      }
    });
    return () => seen.length;
  }

  async choosePicture({ file }: { file: { name: string; mimeType: string; buffer: Buffer } }): Promise<void> {
    await this.page.getByTestId('account-picture-input').setInputFiles(file);
    await expect(this.pictureDialog().getByTestId('account-picture-preview')).toBeVisible();
  }

  pictureDialog(): Locator {
    return this.page.getByRole('dialog', { name: 'Profile picture' });
  }

  async cancelPicture(): Promise<void> {
    await this.pictureDialog().getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(this.pictureDialog()).toBeHidden();
  }

  async savePicture(): Promise<void> {
    const uploaded = this.page.waitForResponse((response) => isPictureUpload(response.request()));
    await this.pictureDialog().getByRole('button', { name: 'Save', exact: true }).click();
    const response = await uploaded;
    expect(response.ok(), `Uploading the picture failed with ${response.status()}: ${await response.text()}`).toBe(true);
    await expect(this.pictureDialog()).toBeHidden();
  }
}

export function isNameSave(request: { method(): string; url(): string }): boolean {
  return request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/users/me/name';
}

export function isPictureUpload(request: { method(): string; url(): string }): boolean {
  return request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/users/me';
}
