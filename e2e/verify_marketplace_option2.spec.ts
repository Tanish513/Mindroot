import { test, expect } from '@playwright/test';

const studentUser = {
  id: 'user-demo-student',
  name: 'Aarav Patel',
  email: 'aarav.patel@mindroot.dev',
  role: 'student',
  tokenBalance: 250,
  trustScore: 4.95
};

test.describe('Marketplace Option 2 Consolidated 2-Row Toolbar', () => {
  test('Consolidated 2-row dynamic toolbar has solid opaque background, sits flush against top, and filters cleanly', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript((student) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(student));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + student.id);
      localStorage.setItem('mindroot_current_role', 'student');
      localStorage.setItem('mindroot_login_role', 'student');
      localStorage.setItem('mindroot_theme', 'light');
    }, studentUser);

    await page.goto('/marketplace');
    await page.waitForLoadState('networkidle');

    // 1. Verify sticky bar has solid opaque background (NOT rgba(0, 0, 0, 0))
    const stickyBar = page.locator('div.sticky');
    await expect(stickyBar).toBeVisible();

    const bg = await stickyBar.evaluate((el) => {
      const cs = window.getComputedStyle(el);
      return cs.backgroundColor;
    });
    console.log('Sticky bar background color:', bg);
    expect(bg).toBe('rgb(255, 255, 255)');

    // 2. Scroll main container by 1100px so the sticky bar is pinned flush to the top
    await page.locator('main').evaluate((el) => {
      el.scrollTop = 1100;
    });
    await page.waitForTimeout(500);

    // Verify it sticks flush with main scrollport (diff = 0)
    const positionCheck = await stickyBar.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const mainR = el.closest('main')?.getBoundingClientRect();
      return Math.abs(r.top - (mainR?.top || 0));
    });
    console.log('Gap between sticky bar and top of scrollport:', positionCheck);
    expect(positionCheck).toBeLessThanOrEqual(1);

    // Capture visual screenshot at scroll depth (Expanded state)
    await page.screenshot({ path: 'screenshots/audit_views/marketplace_option2_consolidated.png' });

    // 3. Test dynamic live filter input
    const inBarSearch = page.locator('input[placeholder="Filter peers, skills..."]');
    await expect(inBarSearch).toBeVisible();
    await inBarSearch.fill('Priya');
    await page.waitForTimeout(300);
    await expect(page.locator('#peer-card-user-demo-priya-mentor')).toBeVisible();

    // Reset button should now be visible with active filter count
    const resetBtn = page.locator('button[title="Reset all active filters"]');
    await expect(resetBtn).toBeVisible();
    await expect(resetBtn).toContainText('Reset');

    // Click Reset
    await resetBtn.click();
    await expect(inBarSearch).toHaveValue('');

    // 4. Test Collapse/Expand toggle
    const toggleBtn = page.locator('button[title*="filter toolbar"]');
    await expect(toggleBtn).toBeVisible();

    // Click to collapse Row 2
    await toggleBtn.click();
    await page.waitForTimeout(300);
    await expect(inBarSearch).not.toBeVisible();

    // Capture visual screenshot in collapsed mode
    await page.screenshot({ path: 'screenshots/audit_views/marketplace_option2_collapsed.png' });

    // Click to re-expand Row 2
    await toggleBtn.click();
    await page.waitForTimeout(300);
    await expect(inBarSearch).toBeVisible();
  });
});
