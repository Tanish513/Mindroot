import { test, expect } from '@playwright/test';

const userFixture = {
  id: 'e2e-student-qr-test',
  name: 'Alex Rivera',
  email: 'alex@mindroot.dev',
  role: 'student',
  tokenBalance: 200,
  trustScore: 4.9
};

const sessionWithQr = {
  id: 'session-with-uploaded-qr',
  title: 'Data Structures Mastery',
  scheduledAt: new Date(Date.now() + 86400000).toISOString(),
  duration: 60,
  status: 'confirmed',
  paymentStatus: 'unpaid',
  pricePerStudent: 399,
  amount: 399,
  teacherId: 'teacher-priya-qr',
  studentId: 'e2e-student-qr-test',
  teacher: {
    id: 'teacher-priya-qr',
    name: 'Dr. Priya Sharma',
    avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2',
    upiId: 'priya.sharma@okaxis',
    hourlyRate: 399
  }
};

const sessionWithoutQr = {
  id: 'session-without-uploaded-qr',
  title: 'Quantum Physics Intro',
  scheduledAt: new Date(Date.now() + 86400000).toISOString(),
  duration: 60,
  status: 'confirmed',
  paymentStatus: 'unpaid',
  pricePerStudent: 499,
  amount: 499,
  teacherId: 'teacher-feynman-no-qr',
  studentId: 'e2e-student-qr-test',
  teacher: {
    id: 'teacher-feynman-no-qr',
    name: 'Prof. Richard Feynman',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb',
    upiId: 'feynman@upi',
    hourlyRate: 499
  }
};

test.describe('UPI Payment Modal: Uploaded QR vs. Direct UPI ID Card', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((user) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(user));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + user.id);
      localStorage.setItem('mindroot_current_role', 'student');
      localStorage.setItem('mindroot_theme', 'light');
    }, userFixture);

    await page.route('**/api/config', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ demoMode: false }) });
    });

    await page.route('**/api/peers', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([sessionWithQr.teacher, sessionWithoutQr.teacher])
      });
    });

    await page.route('**/api/users/profile', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(sessionWithQr.teacher)
      });
    });
  });

  test('Case 1: When mentor uploaded custom QR, display authentic QR code image', async ({ page }) => {
    await page.route('**/api/sessions', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([sessionWithQr])
      });
    });

    await page.route('**/api/payment/mentor-upi/*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          isConfigured: true,
          upiId: 'priya.sharma@okaxis',
          accountHolderName: 'Dr. Priya Sharma',
          upiQrImage: 'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?w=300',
          isIdVerified: true,
          vpaVerified: true
        })
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/schedule');
    await page.waitForLoadState('networkidle');

    // Click Pay via UPI button on confirmed session
    const payBtn = page.locator('button', { hasText: /Pay .* to Mentor via UPI/i });
    await expect(payBtn).toBeVisible({ timeout: 10000 });
    await payBtn.click();

    // Verify modal is open
    await expect(page.locator('h3', { hasText: 'Pay Mentor: Dr. Priya Sharma' })).toBeVisible({ timeout: 5000 });

    // Official uploaded QR image should be displayed
    const qrImg = page.locator('img[alt="Teacher\'s Official UPI QR Code"]');
    await expect(qrImg).toBeVisible();
    await expect(page.locator('text=Official Mentor QR Code')).toBeVisible();

    // No random qrserver.com QR should be present
    const genericQr = page.locator('img[src*="api.qrserver.com"]');
    await expect(genericQr).toHaveCount(0);

    // Capture screenshot evidence
    await page.screenshot({ path: 'screenshots/evidence_payment_with_uploaded_qr.png' });
  });

  test('Case 2: When mentor did NOT upload QR, display high-contrast UPI ID card without generic QR', async ({ page }) => {
    await page.route('**/api/sessions', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([sessionWithoutQr])
      });
    });

    await page.route('**/api/payment/mentor-upi/*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          isConfigured: true,
          upiId: 'feynman@upi',
          accountHolderName: 'Prof. Richard Feynman',
          upiQrImage: null,
          isIdVerified: true,
          vpaVerified: true
        })
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/schedule');
    await page.waitForLoadState('networkidle');

    // Click Pay via UPI button
    const payBtn = page.locator('button', { hasText: /Pay .* to Mentor via UPI/i });
    await expect(payBtn).toBeVisible({ timeout: 10000 });
    await payBtn.click();

    // Verify modal is open
    await expect(page.locator('h3', { hasText: 'Pay Mentor: Prof. Richard Feynman' })).toBeVisible({ timeout: 5000 });

    // No QR image should be displayed
    const anyQrImg = page.locator('img[alt*="QR Code"]');
    await expect(anyQrImg).toHaveCount(0);
    const genericQr = page.locator('img[src*="api.qrserver.com"]');
    await expect(genericQr).toHaveCount(0);

    // Direct UPI ID Payment card should be visible
    await expect(page.locator('text=Pay via Mentor\'s UPI ID')).toBeVisible();
    await expect(page.locator('text=feynman@upi')).toBeVisible();
    await expect(page.locator('button[title="Copy UPI ID"]')).toBeVisible();
    await expect(page.locator('text=Recipient Name:')).toBeVisible();
    await expect(page.locator('text=Prof. Richard Feynman').first()).toBeVisible();

    // Direct mobile/app intent button should be present
    const appIntentBtn = page.locator('a', { hasText: 'Open in GPay / PhonePe / Paytm' });
    await expect(appIntentBtn).toBeVisible();
    await expect(appIntentBtn).toHaveAttribute('href', /upi:\/\/pay\?pa=feynman%40upi/);

    // Enter 12-digit UTR
    const utrInput = page.locator('input[placeholder*="489218201948"]');
    await utrInput.fill('987654321012');

    const confirmBtn = page.locator('button', { hasText: /I Have Transferred/i });
    await expect(confirmBtn).toBeEnabled();

    // Capture screenshot evidence
    await page.screenshot({ path: 'screenshots/evidence_payment_direct_upi_card.png' });
  });
});
