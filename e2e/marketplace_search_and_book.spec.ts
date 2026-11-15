import { test, expect } from '@playwright/test';

const studentUser = {
  id: 'user-demo-student',
  name: 'Aarav Patel',
  email: 'aarav.patel@mindroot.dev',
  role: 'student',
  tokenBalance: 250,
  trustScore: 4.95
};

const mockMentorPriya = {
  id: 'user-demo-priya-mentor',
  name: 'Dr. Priya Sharma',
  email: 'mentor.demo@mindroot.edu',
  role: 'teacher',
  trustScore: 4.98,
  hourlyRate: 499,
  upiId: 'priya.sharma@okaxis',
  avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&q=80',
  skillsTaught: ['Data Structures & Algorithms', 'System Design'],
  userSkills: [
    { id: 'us-p1', type: 'teaches', skill: { id: 's-dsa', name: 'Data Structures & Algorithms', category: 'Software & AI' } }
  ]
};

const mockMentorBlankUpi = {
  id: 'user-demo-blank-upi',
  name: 'Prof. Ramesh Gupta',
  email: 'ramesh@mindroot.edu',
  role: 'teacher',
  trustScore: 4.85,
  hourlyRate: 399,
  upiId: null,
  hasUpiConfigured: false,
  avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb',
  skillsTaught: ['Quantum Physics'],
  userSkills: [
    { id: 'us-r1', type: 'teaches', skill: { id: 's-qp', name: 'Quantum Physics', category: 'Academics' } }
  ]
};

test.describe('Marketplace Search & Auto-Booking Flow (Option 3)', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/config', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ demoMode: true })
      });
    });

    await page.route('**/api/sessions', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([])
      });
    });

    await page.route('**/api/peers', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([mockMentorPriya, mockMentorBlankUpi])
      });
    });

    await page.route('**/api/users/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(studentUser)
      });
    });
  });

  test('Searching a mentor in TopBar and clicking them auto-opens the booking modal and focuses the card', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript((student) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(student));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + student.id);
      localStorage.setItem('mindroot_current_role', 'student');
      localStorage.setItem('mindroot_login_role', 'student');
      localStorage.setItem('mindroot_theme', 'light');
    }, studentUser);

    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    // Type "Priya" in TopBar search input
    const searchInput = page.locator('header input[placeholder*="Search skills, peers"]');
    await expect(searchInput).toBeVisible();
    await searchInput.fill('Priya');

    // Dropdown should display Dr. Priya Sharma under Mentors & Peers
    const priyaResult = page.locator('[data-testid="search-result-peer-user-demo-priya-mentor"]');
    await expect(priyaResult).toBeVisible({ timeout: 5000 });

    // Click on Dr. Priya Sharma in the search dropdown
    await priyaResult.click();

    // Verify navigation to marketplace with ?peer query param
    await page.waitForURL('**/marketplace?peer=user-demo-priya-mentor', { timeout: 5000 });

    // The Booking Modal for Dr. Priya Sharma should automatically be open
    const modalHeading = page.locator('h3:has-text("Book Mentoring Lecture")');
    await expect(modalHeading).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=With Dr. Priya Sharma')).toBeVisible();

    // Capture screenshot of auto-opened booking modal
    await page.screenshot({ path: 'screenshots/evidence_auto_booking_modal.png' });

    // Close the booking modal via close button
    const closeBtn = page.locator('button[aria-label="Close booking modal"]');
    await closeBtn.click();
    await expect(modalHeading).not.toBeVisible();

    // The mentor card should be focused and highlighted in the grid
    const peerCard = page.locator('#peer-card-user-demo-priya-mentor');
    await expect(peerCard).toBeVisible();
    await expect(peerCard).toHaveClass(/ring-2 ring-primary/);

    // Capture screenshot of focused mentor card on marketplace
    await page.screenshot({ path: 'screenshots/evidence_focused_mentor_card.png' });
  });

  test('Direct URL /marketplace?peer=user-demo-priya-mentor automatically triggers the booking modal', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript((student) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(student));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + student.id);
      localStorage.setItem('mindroot_current_role', 'student');
      localStorage.setItem('mindroot_login_role', 'student');
      localStorage.setItem('mindroot_theme', 'light');
    }, studentUser);

    await page.goto('/marketplace?peer=user-demo-priya-mentor');
    await page.waitForLoadState('networkidle');

    // Booking modal should auto-open
    const modalHeading = page.locator('h3:has-text("Book Mentoring Lecture")');
    await expect(modalHeading).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=With Dr. Priya Sharma')).toBeVisible();
  });

  test('Selecting a blank-UPI mentor displays the payments unconfigured notice banner', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript((student) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(student));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + student.id);
      localStorage.setItem('mindroot_current_role', 'student');
      localStorage.setItem('mindroot_login_role', 'student');
      localStorage.setItem('mindroot_theme', 'light');
    }, studentUser);

    await page.goto('/marketplace?peer=user-demo-blank-upi');
    await page.waitForLoadState('networkidle');

    // Should display notice banner and highlight the card
    const noticeBanner = page.locator('text=Prof. Ramesh Gupta has not set up payments yet');
    await expect(noticeBanner).toBeVisible({ timeout: 5000 });

    const card = page.locator('#peer-card-user-demo-blank-upi');
    await expect(card).toBeVisible();
    await expect(card).toHaveClass(/ring-2 ring-primary/);
  });
});
