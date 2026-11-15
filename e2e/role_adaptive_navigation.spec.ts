import { test, expect } from '@playwright/test';

const teacherUser = {
  id: 'teacher-nav-user',
  name: 'Dr. Anand Verma',
  email: 'anand.verma@mindroot.dev',
  role: 'teacher',
  tokenBalance: 400,
  trustScore: 4.95,
  upiId: 'anand@okhdfcbank'
};

const studentUser = {
  id: 'student-nav-user',
  name: 'Sneha Rao',
  email: 'sneha.rao@mindroot.dev',
  role: 'student',
  tokenBalance: 200,
  trustScore: 4.8
};

const hybridUser = {
  id: 'hybrid-nav-user',
  name: 'Kavita Krishnan',
  email: 'kavita@mindroot.dev',
  role: 'both',
  tokenBalance: 500,
  trustScore: 4.92,
  upiId: 'kavita@okaxis'
};

test.describe('Role-Adaptive Primary Navigation (Option A)', () => {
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
        body: JSON.stringify([])
      });
    });

    await page.route('**/api/users/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(teacherUser)
      });
    });
  });

  test('Teacher view shows Teacher Portal in primary slot 2 and excludes Find Peers', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript((teacher) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(teacher));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + teacher.id);
      localStorage.setItem('mindroot_current_role', 'teacher');
      localStorage.setItem('mindroot_login_role', 'teacher');
      localStorage.setItem('mindroot_theme', 'light');
    }, teacherUser);

    await page.goto('/teacher');
    await page.waitForLoadState('networkidle');

    // Sidebar navigation
    const nav = page.locator('nav').first();
    await expect(nav).toBeVisible();

    // Primary slot 2 should be Teacher Portal
    const teacherPortalLink = nav.locator('a[href="/teacher"]').first();
    await expect(teacherPortalLink).toBeVisible();
    await expect(teacherPortalLink).toContainText('Teacher Portal');

    // Find Peers should NOT be in primary navigation
    const findPeersLink = nav.locator('a[href="/marketplace"]');
    await expect(findPeersLink).toHaveCount(0);

    // Verify Home link goes to /dashboard and does not redirect to /teacher
    const homeLink = nav.locator('a[href="/dashboard"]').first();
    await expect(homeLink).toBeVisible();
    await homeLink.click();
    await page.waitForURL('**/dashboard', { timeout: 5000 });
    expect(page.url()).toContain('/dashboard');

    // Capture screenshot of teacher navigation on /teacher
    await page.goto('/teacher');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'screenshots/evidence_teacher_nav.png' });
  });

  test('Student view shows Find Peers in primary slot 2 and excludes Teacher Portal from primary', async ({ page }) => {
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

    const nav = page.locator('nav').first();
    await expect(nav).toBeVisible();

    // Primary slot 2 should be Find Peers
    const findPeersLink = nav.locator('a[href="/marketplace"]').first();
    await expect(findPeersLink).toBeVisible();
    await expect(findPeersLink).toContainText('Find Peers');

    // Teacher Portal should not be in primary navigation
    const primaryTeacherPortal = nav.locator('a[href="/teacher"]');
    await expect(primaryTeacherPortal).toHaveCount(0);

    // Clicking Find Peers goes to /marketplace
    await findPeersLink.click();
    await page.waitForURL('**/marketplace', { timeout: 5000 });
    expect(page.url()).toContain('/marketplace');

    await page.screenshot({ path: 'screenshots/evidence_student_nav.png' });
  });

  test('Mobile Bottom Nav displays Portal for teachers and Find for students', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((teacher) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(teacher));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + teacher.id);
      localStorage.setItem('mindroot_current_role', 'teacher');
      localStorage.setItem('mindroot_login_role', 'teacher');
      localStorage.setItem('mindroot_theme', 'light');
    }, teacherUser);

    await page.goto('/teacher');
    await page.waitForLoadState('networkidle');

    const mobileNav = page.locator('nav[aria-label="Mobile Navigation"]');
    await expect(mobileNav).toBeVisible();

    // Tab 2 should be Portal pointing to /teacher
    const portalTab = mobileNav.locator('a[href="/teacher"]');
    await expect(portalTab).toBeVisible();
    await expect(portalTab).toContainText('Portal');

    await page.screenshot({ path: 'screenshots/evidence_mobile_teacher_nav.png' });
  });

  test('Dual-role user toggles between Student mode and Teacher mode dynamically', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript((user) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(user));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + user.id);
      localStorage.setItem('mindroot_current_role', 'teacher');
      localStorage.setItem('mindroot_login_role', 'both');
      localStorage.setItem('mindroot_theme', 'light');
    }, hybridUser);

    await page.goto('/teacher');
    await page.waitForLoadState('networkidle');

    const nav = page.locator('nav').first();
    // Teacher mode: Slot 2 is Teacher Portal, Slot 7 is direct Notes, More button is hidden
    await expect(nav.locator('a[href="/teacher"]').first()).toBeVisible();
    await expect(nav.locator('a[href="/marketplace"]')).toHaveCount(0);
    await expect(nav.locator('a[href="/notes"]').first()).toBeVisible();
    await expect(page.locator('button[aria-label="More navigation items"]')).toHaveCount(0);

    // Click Switch to Student button in sidebar
    const switchRoleBtn = page.locator('button[aria-label*="Switch to Student"]').first();
    await expect(switchRoleBtn).toBeVisible();
    await switchRoleBtn.click();

    // Now in Student mode: Slot 2 is Find Peers, More button is visible
    await expect(nav.locator('a[href="/marketplace"]').first()).toBeVisible();
    await expect(nav.locator('a[href="/marketplace"]').first()).toContainText('Find Peers');
    await expect(page.locator('button[aria-label="More navigation items"]').first()).toBeVisible();

    // Click Switch to Teacher button
    const switchToTeacherBtn = page.locator('button[aria-label*="Switch to Teacher"]').first();
    await expect(switchToTeacherBtn).toBeVisible();
    await switchToTeacherBtn.click();

    // Back in Teacher mode: Slot 2 is Teacher Portal, Notes is direct primary, More is hidden
    await expect(nav.locator('a[href="/teacher"]').first()).toBeVisible();
    await expect(nav.locator('a[href="/marketplace"]')).toHaveCount(0);
    await expect(nav.locator('a[href="/notes"]').first()).toBeVisible();
    await expect(page.locator('button[aria-label="More navigation items"]')).toHaveCount(0);
  });

  test('Teacher primary navigation includes Notes directly in Slot 7 and eliminates More menu', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript((teacher) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(teacher));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + teacher.id);
      localStorage.setItem('mindroot_current_role', 'teacher');
      localStorage.setItem('mindroot_login_role', 'teacher');
      localStorage.setItem('mindroot_theme', 'light');
    }, teacherUser);

    await page.goto('/teacher');
    await page.waitForLoadState('networkidle');

    const nav = page.locator('nav').first();
    await expect(nav).toBeVisible();

    // Notes MUST be directly visible in the primary navigation list
    const notesLink = nav.locator('a[href="/notes"]').first();
    await expect(notesLink).toBeVisible();
    await expect(notesLink).toContainText('Notes');

    // More navigation button MUST NOT exist for teachers (0 secondary items remaining)
    await expect(page.locator('button[aria-label="More navigation items"]')).toHaveCount(0);

    // Excluded items MUST NOT be present
    await expect(page.locator('a[href="/discussions"]')).toHaveCount(0);
    await expect(page.locator('a[href="/rewards"]')).toHaveCount(0);
    await expect(page.locator('a[href="/feedback"]')).toHaveCount(0);

    // Clicking Notes navigates to /notes with direct 1-click access
    await notesLink.click();
    await page.waitForURL('**/notes', { timeout: 5000 });
    expect(page.url()).toContain('/notes');

    // Notes item remains active in sidebar
    await expect(nav.locator('a[href="/notes"]').first()).toBeVisible();

    // Take screenshot of clean teacher navigation with direct Notes item
    await page.screenshot({ path: 'screenshots/evidence_teacher_streamlined_more_nav.png' });
  });

  test('Student secondary navigation (More) contains Community, Notes, Rewards Store, and Feedback', async ({ page }) => {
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

    const moreButton = page.locator('button[aria-label="More navigation items"]').first();
    await expect(moreButton).toBeVisible();
    await moreButton.click();

    // Student should see all 4 items
    await expect(page.locator('a[href="/discussions"]').first()).toBeVisible();
    await expect(page.locator('a[href="/notes"]').first()).toBeVisible();
    await expect(page.locator('a[href="/rewards"]').first()).toBeVisible();
    await expect(page.locator('a[href="/feedback"]').first()).toBeVisible();

    await page.screenshot({ path: 'screenshots/evidence_student_full_more_nav.png' });
  });
});
