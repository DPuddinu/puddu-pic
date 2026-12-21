import { test as base, expect, type Page } from '@playwright/test';

function readTestEnv(name: 'ADMIN_USERNAME' | 'ADMIN_PASSWORD') {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required in the test env`);
  }
  return value;
}

export function photographerCredentials() {
  return {
    username: readTestEnv('ADMIN_USERNAME'),
    password: readTestEnv('ADMIN_PASSWORD'),
  };
}

export async function loginAsPhotographer(page: Page) {
  const { username, password } = photographerCredentials();
  await page.goto('/admin');
  const loginHeading = page.getByRole('heading', { name: 'Admin Login' });
  const logoutButton = page.getByTitle('Logout');
  await expect(loginHeading.or(logoutButton)).toBeVisible();
  if (await loginHeading.isVisible()) {
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(logoutButton).toBeVisible();
  }
  await expect(page).toHaveURL(/\/admin\/?$/);
}

type PhotographerFixtures = {
  photographerPage: Page;
};

export const test = base.extend<PhotographerFixtures>({
  photographerPage: async ({ page }, provide) => {
    await loginAsPhotographer(page);
    await provide(page);
  },
});

export { expect };
