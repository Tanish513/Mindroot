const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch();
  const outDir = path.join(__dirname, '..', 'screenshots', 'phase5');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const teacher = {
    id: 'user-demo-teacher',
    name: 'Prof. Richard Feynman',
    email: 'feynman@mindroot.edu',
    role: 'teacher',
    tokenBalance: 45,
    trustScore: 4.95,
    hourlyRate: 499,
    upiId: '', // blank UPI to show setup alert
    availability: {
      'Mon-10:00 AM': true,
      'Tue-09:00 AM': true,
      'Tue-11:00 AM': true,
      'Thu-09:00 AM': true,
      'Thu-10:00 AM': true,
      'Fri-10:00 AM': true,
    },
    batchPricing: { 1: 499, 2: 399, 3: 329, 4: 279, 5: 239 }
  };

  const pendingRequest = {
    id: 'req-1',
    title: 'Quantum Field Theory Foundations',
    scheduledAt: new Date(Date.now() + 86400000).toISOString(),
    status: 'pending',
    maxCapacity: 1,
    amount: 499,
    teacherId: teacher.id,
    student: {
      id: 'student-1',
      name: 'Priya Sharma',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'
    }
  };

  const confirmedLecture = {
    id: 'conf-1',
    title: 'Electrodynamics Group Study',
    scheduledAt: new Date(Date.now() + 172800000).toISOString(),
    status: 'confirmed',
    maxCapacity: 3,
    pricePerStudent: 329,
    amount: 987,
    teacherId: teacher.id,
    student: {
      id: 'student-2',
      name: 'Rahul Verma',
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150'
    },
    students: [
      { id: 'student-2', name: 'Rahul Verma', paymentStatus: 'paid', amountPaid: 329 },
      { id: 'student-3', name: 'Ananya Roy', paymentStatus: 'paid', amountPaid: 329 }
    ]
  };

  const configs = [
    { name: 'teacher_portal_revised_desktop_light', width: 1280, height: 900, theme: 'light' },
    { name: 'teacher_portal_revised_desktop_dark', width: 1280, height: 900, theme: 'dark' },
    { name: 'teacher_portal_revised_mobile_light', width: 390, height: 844, theme: 'light' },
    { name: 'teacher_portal_revised_mobile_dark', width: 390, height: 844, theme: 'dark' },
  ];

  for (const cfg of configs) {
    const context = await browser.newContext({
      viewport: { width: cfg.width, height: cfg.height },
      deviceScaleFactor: 2
    });
    const page = await context.newPage();

    await page.addInitScript(({ t, theme }) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(t));
      sessionStorage.setItem('mindroot_current_user', JSON.stringify(t));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + t.id);
      sessionStorage.setItem('mindroot_auth_token', 'dev-token-' + t.id);
      localStorage.setItem('mindroot_current_role', 'teacher');
      localStorage.setItem('mindroot_theme', theme);
      document.documentElement.setAttribute('data-theme', theme);
      if (theme === 'dark') document.documentElement.classList.add('dark');
      else document.documentElement.classList.remove('dark');
    }, { t: teacher, theme: cfg.theme });

    await page.route('**/api/config', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ demoMode: false }) }));
    await page.route('**/api/sessions', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([pendingRequest, confirmedLecture]) }));
    await page.route('**/api/wallet/transactions', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'tx-1', type: 'EARNED', amount: 1499, userId: teacher.id, createdAt: new Date().toISOString() },
        { id: 'tx-2', type: 'EARNED', amount: 998, userId: teacher.id, createdAt: new Date().toISOString() }
      ])
    }));

    await page.goto('http://localhost:5173/teacher-portal', { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);

    const savePath = path.join(outDir, `${cfg.name}.png`);
    await page.screenshot({ path: savePath, fullPage: true });
    console.log(`Saved ${savePath}`);

    // If desktop light, also capture open modal
    if (cfg.name === 'teacher_portal_revised_desktop_light') {
      const editBtn = page.locator('button:has-text("Edit rates")');
      if (await editBtn.isVisible()) {
        await editBtn.click();
        await page.waitForTimeout(300);
        const modalPath = path.join(outDir, 'teacher_portal_revised_edit_rates_modal.png');
        await page.screenshot({ path: modalPath, fullPage: false });
        console.log(`Saved ${modalPath}`);
      }
    }

    await context.close();
  }

  await browser.close();
  console.log('Finished capturing all revised screenshots.');
})();
