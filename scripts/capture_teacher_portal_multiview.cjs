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
    upiId: '', // blank UPI to test setup alert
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

  const themes = ['light', 'dark'];
  const tabs = ['overview', 'schedule', 'pricing', 'earnings'];

  for (const theme of themes) {
    // Desktop Viewports
    const contextDesktop = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 2
    });
    const pageDesktop = await contextDesktop.newPage();

    await pageDesktop.addInitScript(({ t, th }) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(t));
      sessionStorage.setItem('mindroot_current_user', JSON.stringify(t));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + t.id);
      sessionStorage.setItem('mindroot_auth_token', 'dev-token-' + t.id);
      localStorage.setItem('mindroot_current_role', 'teacher');
      localStorage.setItem('mindroot_theme', th);
      document.documentElement.setAttribute('data-theme', th);
      if (th === 'dark') document.documentElement.classList.add('dark');
      else document.documentElement.classList.remove('dark');
    }, { t: teacher, th: theme });

    await pageDesktop.route('**/api/config', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ demoMode: false }) }));
    await pageDesktop.route('**/api/sessions', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([pendingRequest, confirmedLecture]) }));
    await pageDesktop.route('**/api/wallet/transactions', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'tx-1', type: 'EARNED', amount: 1499, userId: teacher.id, createdAt: new Date().toISOString() },
        { id: 'tx-2', type: 'EARNED', amount: 998, userId: teacher.id, createdAt: new Date().toISOString() }
      ])
    }));

    await pageDesktop.goto('http://localhost:5173/teacher-portal', { waitUntil: 'networkidle' });
    await pageDesktop.waitForTimeout(600);

    for (const tab of tabs) {
      if (tab !== 'overview') {
        const tabBtn = pageDesktop.locator(`nav button[title="${tab.charAt(0).toUpperCase() + tab.slice(1)}"]`);
        if (await tabBtn.isVisible()) {
          await tabBtn.click();
          await pageDesktop.waitForTimeout(400);
        }
      }
      const filename = `teacher_multiview_${tab}_desktop_${theme}.png`;
      const savePath = path.join(outDir, filename);
      await pageDesktop.screenshot({ path: savePath, fullPage: true });
      console.log(`Saved ${savePath}`);
    }
    await contextDesktop.close();

    // Mobile Viewport (Overview and Schedule)
    const contextMobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2
    });
    const pageMobile = await contextMobile.newPage();

    await pageMobile.addInitScript(({ t, th }) => {
      localStorage.setItem('mindroot_current_user', JSON.stringify(t));
      sessionStorage.setItem('mindroot_current_user', JSON.stringify(t));
      localStorage.setItem('mindroot_auth_token', 'dev-token-' + t.id);
      sessionStorage.setItem('mindroot_auth_token', 'dev-token-' + t.id);
      localStorage.setItem('mindroot_current_role', 'teacher');
      localStorage.setItem('mindroot_theme', th);
      document.documentElement.setAttribute('data-theme', th);
      if (th === 'dark') document.documentElement.classList.add('dark');
      else document.documentElement.classList.remove('dark');
    }, { t: teacher, th: theme });

    await pageMobile.route('**/api/config', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ demoMode: false }) }));
    await pageMobile.route('**/api/sessions', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([pendingRequest, confirmedLecture]) }));
    await pageMobile.route('**/api/wallet/transactions', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'tx-1', type: 'EARNED', amount: 1499, userId: teacher.id, createdAt: new Date().toISOString() },
        { id: 'tx-2', type: 'EARNED', amount: 998, userId: teacher.id, createdAt: new Date().toISOString() }
      ])
    }));

    await pageMobile.goto('http://localhost:5173/teacher-portal', { waitUntil: 'networkidle' });
    await pageMobile.waitForTimeout(600);

    const mobileSavePath = path.join(outDir, `teacher_multiview_overview_mobile_${theme}.png`);
    await pageMobile.screenshot({ path: mobileSavePath, fullPage: true });
    console.log(`Saved ${mobileSavePath}`);

    await contextMobile.close();
  }

  await browser.close();
  console.log('Finished capturing all multi-view screenshots.');
})();
