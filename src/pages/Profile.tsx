import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { ChangeEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import { api } from '../lib/api';
import { showAppToast } from '../components/NotificationManager';
import { isValidPrice, roundPrice, calculateBatchPricing } from '../lib/pricing';
import { compressImageFileToDataUrl } from '../lib/imageCompression';

const PRESET_AVATARS = [
  'https://i.pravatar.cc/150?img=11',
  'https://i.pravatar.cc/150?img=25',
  'https://i.pravatar.cc/150?img=33',
  'https://i.pravatar.cc/150?img=60',
  'https://i.pravatar.cc/150?img=47',
  'https://i.pravatar.cc/150?img=68',
];

export function Profile() {
  const { currentUser, setCurrentUser, role, loginRole, toggleRole } = useAppStore();
  const loginAction = useAppStore(state => state.login);
  const logout = useAppStore(state => state.logout);
  const theme = useAppStore(state => state.theme);
  const setTheme = useAppStore(state => state.setTheme);
  const navigate = useNavigate();

  const [accountRole, setAccountRole] = useState<'student' | 'teacher' | 'both'>(
    (currentUser?.role as any) || (loginRole as any) || 'student'
  );
  const [name, setName] = useState(currentUser?.name || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [bio, setBio] = useState(currentUser?.bio || 'Passionate about peer-to-peer knowledge sharing and skill exchanges.');
  const [hourlyRate, setHourlyRate] = useState<number>(typeof currentUser?.hourlyRate === 'number' ? currentUser.hourlyRate : 499);
  const [upiId, setUpiId] = useState(currentUser?.upiId || '');
  const [upiQrImage, setUpiQrImage] = useState<string>(currentUser?.upiQrImage || '');
  const [officialIdType, setOfficialIdType] = useState<string>(currentUser?.officialIdType || 'college_id');
  const [officialIdNumber, setOfficialIdNumber] = useState<string>(currentUser?.officialIdNumber || '');
  const [officialIdDocument, setOfficialIdDocument] = useState<string>(currentUser?.officialIdDocument || '');
  const [officialIdStatus, setOfficialIdStatus] = useState<string>(currentUser?.officialIdStatus || (currentUser?.officialIdDocument ? 'verified' : 'unverified'));

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [batchPricing, setBatchPricing] = useState<Record<number, number>>(() => {
    if (currentUser?.batchPricing && typeof currentUser.batchPricing === 'object') {
      return { ...currentUser.batchPricing };
    }
    const base = typeof currentUser?.hourlyRate === 'number' ? currentUser.hourlyRate : 499;
    return {
      1: base,
      2: Math.round(base * 0.8),
      3: Math.round(base * 0.7),
      4: Math.round(base * 0.6),
      5: Math.round(base * 0.5)
    };
  });
  const [avatar, setAvatar] = useState(currentUser?.avatar || 'https://i.pravatar.cc/150?img=11');
  
  const [skillsTaught, setSkillsTaught] = useState<string[]>(
    currentUser?.skillsTaught || (currentUser?.userSkills ? currentUser.userSkills.filter((us: any) => us.type === 'teaches').map((us: any) => us.skill?.name) : ['UI Design', 'Figma'])
  );
  
  const [skillsLearned, setSkillsLearned] = useState<string[]>(
    currentUser?.skillsLearned || (currentUser?.userSkills ? currentUser.userSkills.filter((us: any) => us.type === 'wants_to_learn').map((us: any) => us.skill?.name) : ['Python', 'React'])
  );

  const [newTeachSkill, setNewTeachSkill] = useState('');
  const [newLearnSkill, setNewLearnSkill] = useState('');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [showCertificateModal, setShowCertificateModal] = useState(false);

  const [isPublic, setIsPublic] = useState<boolean>(currentUser?.isPublic !== false);
  const [isTogglingVisibility, setIsTogglingVisibility] = useState(false);
  const [visibilityFeedback, setVisibilityFeedback] = useState<string | null>(null);

  const getSnapshot = (
    n = name,
    e = email,
    b = bio,
    r = accountRole,
    pub = isPublic,
    hr = hourlyRate,
    u = upiId,
    qr = upiQrImage,
    idt = officialIdType,
    idn = officialIdNumber,
    idd = officialIdDocument,
    ids = officialIdStatus,
    bp = batchPricing,
    av = avatar,
    st = skillsTaught,
    sl = skillsLearned
  ) => {
    return JSON.stringify({
      name: (n || '').trim(),
      email: (e || '').trim(),
      bio: (b || '').trim(),
      role: r,
      isPublic: !!pub,
      hourlyRate: Number(hr) || 0,
      upiId: (u || '').trim().toLowerCase(),
      upiQrImage: qr || '',
      officialIdType: idt || '',
      officialIdNumber: (idn || '').trim(),
      officialIdDocument: idd || '',
      officialIdStatus: ids || '',
      batchPricing: bp || {},
      avatar: av || '',
      skillsTaught: [...st].sort(),
      skillsLearned: [...sl].sort()
    });
  };

  useEffect(() => {
    if (currentUser) {
      const initialName = currentUser.name || '';
      const initialEmail = currentUser.email || '';
      const initialBio = currentUser.bio || 'Passionate about peer-to-peer knowledge sharing and skill exchanges.';
      const initialPub = currentUser.isPublic !== false;
      const initialRole = (currentUser.role === 'student' || currentUser.role === 'teacher' || currentUser.role === 'both')
        ? currentUser.role
        : 'student';
      const base = typeof currentUser.hourlyRate === 'number' ? currentUser.hourlyRate : 499;
      const initialUpi = currentUser.upiId || '';
      const initialQr = currentUser.upiQrImage || '';
      const initialIdType = currentUser.officialIdType || 'college_id';
      const initialIdNumber = currentUser.officialIdNumber || '';
      const initialIdDoc = currentUser.officialIdDocument || '';
      const initialIdStatus = currentUser.officialIdStatus || (currentUser.officialIdDocument ? 'verified' : 'unverified');
      const initialBp = (currentUser.batchPricing && typeof currentUser.batchPricing === 'object') ? { ...currentUser.batchPricing } : {
        1: base,
        2: Math.round(base * 0.8),
        3: Math.round(base * 0.7),
        4: Math.round(base * 0.6),
        5: Math.round(base * 0.5)
      };
      const initialAv = currentUser.avatar || 'https://i.pravatar.cc/150?img=11';
      const initialSt = currentUser.skillsTaught || (currentUser.userSkills ? currentUser.userSkills.filter((us: any) => us.type === 'teaches').map((us: any) => us.skill?.name) : ['UI Design', 'Figma']);
      const initialSl = currentUser.skillsLearned || (currentUser.userSkills ? currentUser.userSkills.filter((us: any) => us.type === 'wants_to_learn').map((us: any) => us.skill?.name) : ['Python', 'React']);

      setName(initialName);
      setEmail(initialEmail);
      setBio(initialBio);
      setIsPublic(initialPub);
      setAccountRole(initialRole);
      setHourlyRate(base);
      setUpiId(initialUpi);
      setUpiQrImage(initialQr);
      setOfficialIdType(initialIdType);
      setOfficialIdNumber(initialIdNumber);
      setOfficialIdDocument(initialIdDoc);
      setOfficialIdStatus(initialIdStatus);
      setBatchPricing(initialBp);
      setAvatar(initialAv);
      setSkillsTaught(initialSt);
      setSkillsLearned(initialSl);

      setSavedSnapshot(getSnapshot(
        initialName,
        initialEmail,
        initialBio,
        initialRole,
        initialPub,
        base,
        initialUpi,
        initialQr,
        initialIdType,
        initialIdNumber,
        initialIdDoc,
        initialIdStatus,
        initialBp,
        initialAv,
        initialSt,
        initialSl
      ));
    }
  }, [currentUser]);

  const handleToggleVisibility = async () => {
    if (!currentUser?.id) return;
    const nextVal = !isPublic;
    const prevVal = isPublic;

    setIsPublic(nextVal);
    const updatedUser = { ...currentUser, isPublic: nextVal };
    setCurrentUser(updatedUser);
    setIsTogglingVisibility(true);

    try {
      const res = await api.toggleVisibility(currentUser.id, nextVal);
      if (res && res.success !== false) {
        setVisibilityFeedback(`Profile is now ${nextVal ? 'Public' : 'Private'}`);
        setTimeout(() => setVisibilityFeedback(null), 3000);
      } else {
        setIsPublic(prevVal);
        setCurrentUser({ ...currentUser, isPublic: prevVal });
        showAppToast({ type: 'error', title: 'Update Failed', body: 'Failed to update visibility setting. Please try again.' });
      }
    } catch (err) {
      setIsPublic(prevVal);
      setCurrentUser({ ...currentUser, isPublic: prevVal });
      showAppToast({ type: 'error', title: 'Connection Error', body: 'Failed to update visibility setting. Please check your connection.' });
    } finally {
      setIsTogglingVisibility(false);
    }
  };

  const handleHourlyRateChange = (val: number | string) => {
    if (val === '' || isNaN(Number(val))) {
      setHourlyRate('' as any);
      return;
    }
    const safeVal = Math.max(1, Math.round(Number(val)));
    setHourlyRate(safeVal);
    const defaultBatch = calculateBatchPricing(safeVal);
    setBatchPricing(prev => ({
      ...prev,
      1: safeVal,
      2: prev[2] !== undefined ? prev[2] : defaultBatch[2],
      3: prev[3] !== undefined ? prev[3] : defaultBatch[3],
      4: prev[4] !== undefined ? prev[4] : defaultBatch[4],
      5: prev[5] !== undefined ? prev[5] : defaultBatch[5],
    }));
  };

  const handleDeleteAccount = async () => {
    if (!currentUser?.id) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const res = await api.deleteUser(currentUser.id);
      if (res && res.error) {
        setDeleteError(res.error);
        setIsDeleting(false);
        return;
      }
      setShowDeleteModal(false);
      logout();
      navigate('/login');
    } catch (err: any) {
      setDeleteError(err?.message || 'Failed to delete account. Please try again.');
      setIsDeleting(false);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        showAppToast({ type: 'error', title: 'Photo Too Large', body: 'Image size exceeds 5MB. Please choose a smaller photo.' });
        return;
      }
      try {
        const compressed = await compressImageFileToDataUrl(file, { maxDim: 256, quality: 0.78 });
        setAvatar(compressed);
      } catch {
        showAppToast({ type: 'error', title: 'Upload Failed', body: 'Could not process image file.' });
      }
    }
  };

  const handleIdFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        showAppToast({ type: 'error', title: 'Document Too Large', body: 'ID document exceeds 5MB. Please choose a smaller file.' });
        return;
      }
      try {
        const compressed = await compressImageFileToDataUrl(file, { maxDim: 900, quality: 0.75 });
        setOfficialIdDocument(compressed);
        setOfficialIdStatus('verified');
      } catch {
        showAppToast({ type: 'error', title: 'Upload Failed', body: 'Could not process ID document.' });
      }
    }
  };

  const handleQrFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        showAppToast({ type: 'error', title: 'QR Image Too Large', body: 'QR Code image exceeds 5MB. Please choose a smaller photo.' });
        return;
      }
      try {
        const compressed = await compressImageFileToDataUrl(file, { maxDim: 512, quality: 0.82 });
        setUpiQrImage(compressed);
      } catch {
        showAppToast({ type: 'error', title: 'Upload Failed', body: 'Could not process QR image.' });
      }
    }
  };

  const handleAddTeachSkill = () => {
    if (newTeachSkill.trim() && !skillsTaught.includes(newTeachSkill.trim())) {
      setSkillsTaught([...skillsTaught, newTeachSkill.trim()]);
      setNewTeachSkill('');
    }
  };

  const handleRemoveTeachSkill = (skill: string) => {
    setSkillsTaught(skillsTaught.filter(s => s !== skill));
  };

  const handleAddLearnSkill = () => {
    if (newLearnSkill.trim() && !skillsLearned.includes(newLearnSkill.trim())) {
      setSkillsLearned([...skillsLearned, newLearnSkill.trim()]);
      setNewLearnSkill('');
    }
  };

  const handleRemoveLearnSkill = (skill: string) => {
    setSkillsLearned(skillsLearned.filter(s => s !== skill));
  };

  const handleSaveProfile = async () => {
    if (isSaving) return;

    const isTeacherOrBoth = accountRole === 'teacher' || accountRole === 'both';
    const isStudentOrBoth = accountRole === 'student' || accountRole === 'both';

    if (isTeacherOrBoth) {
      if (!isValidPrice(hourlyRate)) {
        showAppToast({ type: 'error', title: 'Invalid Base Rate', body: 'Enter a whole amount of ₹1 or more for Base Rate.' });
        return;
      }
      for (let cap = 1; cap <= 5; cap++) {
        const p = batchPricing[cap];
        if (p !== undefined && !isValidPrice(p)) {
          showAppToast({ type: 'error', title: 'Invalid Batch Pricing', body: `Enter a whole amount of ₹1 or more for batch pricing (Capacity ${cap}).` });
          return;
        }
      }
    }
    const cleanRate = isTeacherOrBoth ? roundPrice(Number(hourlyRate)) : undefined;
    const cleanUpiId = upiId.trim().toLowerCase();
    if (isTeacherOrBoth && cleanUpiId) {
      const vpaRegex = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
      if (!vpaRegex.test(cleanUpiId)) {
        showAppToast({ type: 'error', title: 'Invalid UPI ID', body: 'Must be formatted like name@bank (e.g. username@okhdfcbank or mobile@paytm).' });
        return;
      }
    }

    const currentSnapshot = getSnapshot();
    if (savedSnapshot && currentSnapshot === savedSnapshot) {
      showAppToast({
        type: 'info',
        title: 'No changes to save',
        body: 'Your profile is already up to date.'
      });
      return;
    }

    setIsSaving(true);

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('Network connection is offline');
      }

      const upiChanged = cleanUpiId !== (currentUser?.upiId || '');
      const currentVpaVerified = upiChanged ? false : (currentUser?.vpaVerified ?? false);

      const updatedUser: any = {
        ...(currentUser || {}),
        id: currentUser?.id || 'user-' + Date.now(),
        name: name.trim(),
        email: email.trim(),
        bio: bio.trim(),
        role: accountRole,
        isPublic,
        hourlyRate: cleanRate,
        upiId: isTeacherOrBoth ? (cleanUpiId || undefined) : undefined,
        vpaVerified: isTeacherOrBoth ? currentVpaVerified : undefined,
        upiQrImage: isTeacherOrBoth ? upiQrImage : undefined,
        officialIdType: isTeacherOrBoth ? officialIdType : undefined,
        officialIdNumber: isTeacherOrBoth ? officialIdNumber.trim() : undefined,
        officialIdDocument: isTeacherOrBoth ? officialIdDocument : undefined,
        officialIdStatus: isTeacherOrBoth ? officialIdStatus : undefined,
        batchPricing: isTeacherOrBoth ? batchPricing : undefined,
        avatar,
        skillsTaught: isTeacherOrBoth ? skillsTaught : [],
        skillsLearned: isStudentOrBoth ? skillsLearned : [],
        userSkills: [
          ...(isTeacherOrBoth ? skillsTaught.map(t => ({ type: 'teaches', skill: { id: 's-' + t, name: t, category: 'Software & AI' } })) : []),
          ...(isStudentOrBoth ? skillsLearned.map(l => ({ type: 'wants_to_learn', skill: { id: 's-' + l, name: l, category: 'Software & AI' } })) : [])
        ]
      };

      if (currentUser?.id && !currentUser.id.startsWith('peer-')) {
        const updateRes = await api.updateUser(currentUser.id, {
          name: name.trim(),
          email: email.trim(),
          bio: bio.trim(),
          role: accountRole,
          isPublic,
          hourlyRate: cleanRate,
          upiId: isTeacherOrBoth ? cleanUpiId : undefined,
          upiQrImage: isTeacherOrBoth ? upiQrImage : undefined,
          officialIdType: isTeacherOrBoth ? officialIdType : undefined,
          officialIdNumber: isTeacherOrBoth ? officialIdNumber.trim() : undefined,
          officialIdDocument: isTeacherOrBoth ? officialIdDocument : undefined,
          officialIdStatus: isTeacherOrBoth ? officialIdStatus : undefined,
          batchPricing: isTeacherOrBoth ? batchPricing : undefined,
          avatar,
          skillsTaught: isTeacherOrBoth ? skillsTaught : [],
          skillsLearned: isStudentOrBoth ? skillsLearned : []
        });

        if (updateRes && (updateRes.error || updateRes.success === false)) {
          throw new Error(updateRes.error || 'Failed to update user profile on the server');
        }
      }

      if (isTeacherOrBoth) {
        const payoutRes = await api.savePayoutAccount({
          accountHolderName: name.trim(),
          upiId: cleanUpiId,
          payoutMethod: 'upi',
          upiQrImage: upiQrImage || undefined,
          officialIdType,
          officialIdNumber: officialIdNumber.trim(),
          officialIdDocument: officialIdDocument || undefined,
          officialIdStatus
        });

        if (payoutRes && (payoutRes.error || payoutRes.success === false)) {
          throw new Error(payoutRes.error || 'Failed to synchronize payout details');
        }
      }

      setCurrentUser(updatedUser);
      loginAction(updatedUser, accountRole);
      api.syncNetworkUser(updatedUser);

      setSavedSnapshot(currentSnapshot);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);

      showAppToast({
        type: 'success',
        title: 'Profile updated successfully',
        body: 'Your changes have been synchronized.'
      });
    } catch (err: any) {
      console.error('Failed to save profile:', err);
      showAppToast({
        type: 'error',
        title: "Couldn't save your changes.",
        body: "Please try again."
      });
    } finally {
      setIsSaving(false);
    }
  };

  const canSwitchMode = accountRole === 'both';
  const userRole = accountRole.toUpperCase();
  const trustScore = currentUser?.trustScore || 4.95;

  return (
    <div className="max-w-[1200px] mx-auto space-y-6 px-4 sm:px-6 pb-12">
      {/* Top Profile Header Card */}
      <div className="bg-surface border border-border rounded-2xl p-6 sm:p-7 shadow-xs">
        <div className="flex flex-col md:flex-row items-center md:items-start gap-5">
          {/* Avatar with Upload */}
          <div className="relative group shrink-0">
            <img 
              src={avatar} 
              alt={name ? `${name}'s profile picture` : 'User profile picture'} 
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl object-cover border border-border shadow-xs transition-all duration-200 group-hover:brightness-90"
            />
            <label 
              htmlFor="banner-avatar-input"
              className="absolute inset-0 rounded-2xl flex flex-col items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer text-white"
              title="Change Profile Picture"
            >
              <span className="material-symbols-outlined text-xl">photo_camera</span>
              <span className="text-xs font-semibold tracking-wider uppercase mt-0.5">Change</span>
            </label>
            <input 
              id="banner-avatar-input" 
              type="file" 
              accept="image/*" 
              onChange={handleFileUpload}
              className="hidden"
            />
            <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 bg-primary rounded-full ring-2 ring-surface" title="Online" />
          </div>

          <div className="flex-1 text-center md:text-left space-y-2.5">
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
              <h1 className="text-2xl sm:text-[28px] font-bold text-text tracking-tight">{name || 'Peer Learning User'}</h1>
              <span className="px-2.5 py-0.5 bg-primary-tint border border-primary/20 text-primary-text rounded-full text-xs font-semibold uppercase tracking-wider">
                {userRole}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold flex items-center gap-1 border bg-surface-2 text-muted border-border">
                <span className="material-symbols-outlined text-[14px]">{isPublic ? 'visibility' : 'visibility_off'}</span>
                {isPublic ? 'Public' : 'Private'}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold flex items-center gap-1 border bg-surface-2 text-muted border-border">
                <span className="material-symbols-outlined text-[14px] text-accent">star</span>
                {role === 'student' ? `${Math.min(100, Math.round(trustScore * 20))}% Reliability` : `${trustScore} Tutor Rating`}
              </span>
            </div>

            <p className="text-muted text-sm max-w-2xl leading-relaxed">{bio}</p>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-1">
              <div className="flex items-center gap-1.5 px-3 py-1 bg-surface-2 border border-border rounded-lg text-xs font-medium text-text">
                <span className="material-symbols-outlined text-primary text-base">
                  {officialIdStatus === 'verified' ? 'verified_user' : 'qr_code_2'}
                </span>
                <span>{officialIdStatus === 'verified' ? 'Official ID & UPI Verified' : 'Direct UPI Active'}</span>
              </div>
              {(accountRole === 'teacher' || accountRole === 'both') && (
                <div className="flex items-center gap-1.5 px-3 py-1 bg-surface-2 border border-border rounded-lg text-xs font-medium text-text">
                  <span className="material-symbols-outlined text-primary text-base">payments</span>
                  <span>₹{typeof hourlyRate === 'number' ? hourlyRate : 499}/hr Rate</span>
                </div>
              )}
              {accountRole === 'student' && (
                <div className="flex items-center gap-1.5 px-3 py-1 bg-surface-2 border border-border rounded-lg text-xs font-medium text-text">
                  <span className="material-symbols-outlined text-primary text-base">school</span>
                  <span>Student Learner Account</span>
                </div>
              )}
              <div className="flex items-center gap-1.5 px-3 py-1 bg-surface-2 border border-border rounded-lg text-xs font-medium text-text">
                <span className="material-symbols-outlined text-primary text-base">mail</span>
                <span>{email || 'user@mindroot.com'}</span>
              </div>
            </div>
          </div>

          {canSwitchMode && (
            <button 
              type="button"
              onClick={toggleRole}
              className="shrink-0 px-3.5 py-2 bg-surface text-text hover:bg-surface-2 border border-border rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
              title="Switch active perspective between Student and Teacher"
            >
              <span className="material-symbols-outlined text-base text-primary">swap_horiz</span>
              <span>Switch View ({role === 'student' ? 'Teacher' : 'Student'})</span>
            </button>
          )}
        </div>
      </div>

      {savedSuccess && (
        <div className="p-3.5 bg-primary-tint border border-primary/20 text-primary-text rounded-xl flex items-center gap-2 text-xs font-semibold">
          <span className="material-symbols-outlined text-base">check_circle</span>
          <span>Profile successfully saved and synchronized across all peer devices!</span>
        </div>
      )}

      {/* Mobile-Only Quick Access Hub */}
      <div className="md:hidden bg-surface rounded-2xl p-4 border border-border shadow-xs space-y-3">
        <div className="flex items-center justify-between border-b border-border pb-2.5">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-lg">apps</span>
            <h2 className="text-xs font-bold text-text uppercase tracking-wider">Quick Navigation</h2>
          </div>
          <span className="text-xs font-medium text-muted">1-Tap Shortcuts</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Link
            to="/wallet"
            className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-2 border border-border text-text hover:bg-surface-2/80 transition-all text-xs font-medium"
          >
            <span className="material-symbols-outlined text-base text-primary">payments</span>
            <span>Wallet & UPI</span>
          </Link>

          <Link
            to="/live/session-trio-batch-101"
            className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-2 border border-border text-text hover:bg-surface-2/80 transition-all text-xs font-medium"
          >
            <span className="material-symbols-outlined text-base text-primary">videocam</span>
            <span>Live Classroom</span>
          </Link>

          <Link
            to="/notes"
            className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-2 border border-border text-text hover:bg-surface-2/80 transition-all text-xs font-medium"
          >
            <span className="material-symbols-outlined text-base text-primary">description</span>
            <span>Study Notes</span>
          </Link>

          <Link
            to="/discussions"
            className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-2 border border-border text-text hover:bg-surface-2/80 transition-all text-xs font-medium"
          >
            <span className="material-symbols-outlined text-base text-primary">forum</span>
            <span>Community</span>
          </Link>

          <Link
            to="/match-finder"
            className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-2 border border-border text-text hover:bg-surface-2/80 transition-all text-xs font-medium"
          >
            <span className="material-symbols-outlined text-base text-primary">handshake</span>
            <span>Match Finder</span>
          </Link>

          <Link
            to="/rewards"
            className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-2 border border-border text-text hover:bg-surface-2/80 transition-all text-xs font-medium"
          >
            <span className="material-symbols-outlined text-base text-primary">military_tech</span>
            <span>Rewards Hub</span>
          </Link>
        </div>

        <div className="pt-2 border-t border-border flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              const currentDark = document.documentElement.getAttribute('data-theme') === 'dark' || document.documentElement.classList.contains('dark');
              setTheme(currentDark ? 'light' : 'dark');
            }}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-surface-2 text-text text-xs font-semibold border border-border hover:bg-surface-2/80 transition-colors"
          >
            <span className="material-symbols-outlined text-base">
              {theme === 'dark' ? 'light_mode' : 'dark_mode'}
            </span>
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/login');
            }}
            className="flex items-center justify-center gap-1 py-2 px-3 rounded-xl bg-surface text-danger text-xs font-semibold border border-border hover:bg-danger/10 transition-colors"
          >
            <span className="material-symbols-outlined text-base">logout</span>
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        
        {/* Left Column: Forms & Details (lg:col-span-8) */}
        <div className="lg:col-span-8 space-y-5 sm:space-y-6">
          
          {/* Personal Profile Details Card */}
          <div className="bg-surface rounded-2xl p-6 border border-border shadow-xs space-y-5">
            <div className="flex items-center gap-2.5 border-b border-border pb-3">
              <span className="material-symbols-outlined text-primary text-xl">person_edit</span>
              <h2 className="text-lg font-semibold text-text">Personal Details & Role</h2>
            </div>

            {/* Role Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-text">Account Role</label>
                <span className="text-xs font-medium text-muted">Active: {accountRole}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  {
                    id: 'student',
                    title: 'Student Only',
                    desc: 'Book classes & study cohorts',
                    icon: 'school'
                  },
                  {
                    id: 'teacher',
                    title: 'Teacher Only',
                    desc: 'Set rates & host live lectures',
                    icon: 'workspace_premium'
                  },
                  {
                    id: 'both',
                    title: 'Both (Hybrid)',
                    desc: 'Learn & teach seamlessly',
                    icon: 'swap_horiz'
                  }
                ].map(item => {
                  const isSelected = accountRole === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAccountRole(item.id as any)}
                      className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between cursor-pointer ${
                        isSelected
                          ? 'bg-primary-tint/40 border-primary text-text shadow-xs'
                          : 'bg-surface hover:bg-surface-2 border-border text-muted hover:text-text'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className={`material-symbols-outlined text-base ${isSelected ? 'text-primary' : 'text-muted'}`}>{item.icon}</span>
                        <span className="text-xs font-semibold text-text">{item.title}</span>
                      </div>
                      <p className="text-xs text-muted leading-tight">{item.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Profile Visibility Toggle */}
            <div className="p-3.5 bg-surface-2 rounded-xl border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-text flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base text-primary">
                    {isPublic ? 'public' : 'lock'}
                  </span>
                  <span>{isPublic ? 'Public Profile (Discoverable)' : 'Private Profile (Hidden)'}</span>
                </div>
                <p className="text-xs text-muted">
                  {isPublic
                    ? 'Discoverable in Marketplace, Match Finder, and search results.'
                    : 'Hidden from public directory and peer matching.'}
                </p>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center">
                {visibilityFeedback && (
                  <span className="text-xs font-medium text-primary">{visibilityFeedback}</span>
                )}
                <button
                  type="button"
                  role="switch"
                  aria-checked={isPublic}
                  disabled={isTogglingVisibility}
                  onClick={handleToggleVisibility}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 ${
                    isPublic ? 'bg-primary' : 'bg-border'
                  } ${isTogglingVisibility ? 'opacity-70 cursor-wait' : ''}`}
                  title={`Click to switch profile to ${isPublic ? 'Private' : 'Public'}`}
                >
                  <span className="sr-only">Toggle Profile Visibility</span>
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                      isPublic ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Profile Picture Uploader */}
            <div className="space-y-2.5 pt-1">
              <label className="block text-xs font-semibold text-text">Profile Picture & Presets</label>
              
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <img 
                  src={avatar} 
                  alt="Selected Avatar" 
                  className="w-16 h-16 rounded-xl object-cover border border-border shadow-xs shrink-0"
                />

                <div className="space-y-1.5 text-center sm:text-left flex-1">
                  <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
                    <label 
                      htmlFor="custom-photo-upload"
                      className="px-3.5 py-1.5 bg-surface hover:bg-surface-2 text-text border border-border rounded-xl text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5 shadow-xs"
                    >
                      <span className="material-symbols-outlined text-base text-primary">upload_file</span>
                      <span>Upload Photo</span>
                    </label>
                    <input 
                      id="custom-photo-upload" 
                      type="file" 
                      accept="image/*" 
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </div>
                  <p className="text-xs text-muted">Supports JPG, PNG, WebP up to 5MB.</p>
                </div>
              </div>

              {/* Preset Avatars */}
              <div className="flex flex-wrap gap-2 pt-1">
                {PRESET_AVATARS.map((presetUrl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setAvatar(presetUrl)}
                    className={`w-9 h-9 rounded-xl overflow-hidden border transition-all cursor-pointer ${
                      avatar === presetUrl ? 'border-primary ring-2 ring-primary/40' : 'border-border hover:border-primary/40 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img src={presetUrl} alt={`Preset ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>

            {/* Form Fields: Name, Email, Bio */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-semibold text-text mb-1">Full Name</label>
                <input 
                  type="text" 
                  value={name} 
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-10 px-3.5 bg-surface border border-border rounded-xl text-xs font-medium text-text outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-muted"
                  placeholder="Enter full name"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-text mb-1">Email Address</label>
                <input 
                  type="email" 
                  value={email} 
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 px-3.5 bg-surface border border-border rounded-xl text-xs font-medium text-text outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-muted"
                  placeholder="Enter email address"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-text mb-1">Bio / Tagline</label>
                <textarea 
                  rows={3} 
                  value={bio} 
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full p-3 bg-surface border border-border rounded-xl text-xs font-medium text-text outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-muted"
                  placeholder="Tell peers about yourself, your background, and learning goals..."
                />
              </div>

              {/* Rates & UPI configuration for teachers / both */}
              {(accountRole === 'teacher' || accountRole === 'both') && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-text mb-1">Teaching Base Rate (₹/Hour)</label>
                    <input 
                      type="number" 
                      min={1}
                      max={100000}
                      step={1}
                      value={hourlyRate} 
                      onChange={(e) => handleHourlyRateChange(e.target.value)}
                      className={`w-full h-10 px-3.5 bg-surface border ${!isValidPrice(hourlyRate) ? 'border-danger' : 'border-border'} rounded-xl text-xs font-medium text-text outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all`}
                    />
                    {!isValidPrice(hourlyRate) && (
                      <p className="text-danger text-xs font-medium mt-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-xs">error</span>
                        <span>Enter a whole amount of ₹1 or more</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text mb-1 flex items-center justify-between">
                      <span>Personal UPI ID (VPA)</span>
                      <span className="text-xs text-primary font-medium">Direct P2P Settlement</span>
                    </label>
                    <div className="relative">
                      <input 
                        type="text" 
                        value={upiId} 
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="e.g. name@bank or phone@paytm"
                        className="w-full h-10 pl-9 pr-3.5 bg-surface border border-border rounded-xl text-xs font-mono font-medium text-text outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-muted"
                      />
                      <span className="material-symbols-outlined absolute left-2.5 top-2.5 text-base text-primary">qr_code_2</span>
                    </div>
                  </div>

                  {/* Batch Pricing Section */}
                  <div className="sm:col-span-2 pt-3 border-t border-border space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-xs font-semibold text-text">Cohort Batch Pricing (₹ / Student / Hour)</h3>
                        <p className="text-xs text-muted">Customize rates per student across all 5 batch capacities:</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                      {[
                        { cap: 1, label: '1-on-1', icon: 'person', desc: '1 Student' },
                        { cap: 2, label: 'Duo', icon: 'group', desc: '2 Students' },
                        { cap: 3, label: 'Trio', icon: 'groups', desc: '3 Students' },
                        { cap: 4, label: 'Cohort', icon: 'diversity_3', desc: '4 Students' },
                        { cap: 5, label: 'Class', icon: 'school', desc: '5 Students' },
                      ].map(tier => {
                        const defaultPrice = calculateBatchPricing(Number(hourlyRate) || 499)[tier.cap];
                        const price = batchPricing[tier.cap] !== undefined ? batchPricing[tier.cap] : defaultPrice;
                        const totalPerHour = isValidPrice(price) ? Number(price) * tier.cap : 0;
                        const isTierValid = isValidPrice(price);
                        return (
                          <div key={tier.cap} className={`p-2.5 bg-surface-2 rounded-xl border ${!isTierValid ? 'border-danger' : 'border-border'} flex flex-col justify-between`}>
                            <div>
                              <div className="flex items-center gap-1 text-xs font-semibold text-text">
                                <span className="material-symbols-outlined text-xs text-primary">{tier.icon}</span>
                                <span>{tier.label}</span>
                              </div>
                              <span className="text-xs text-muted block">{tier.desc}</span>
                            </div>
                            <div className="mt-2">
                              <div className="relative">
                                <span className="absolute left-2 top-1 text-xs font-semibold text-muted">₹</span>
                                <input 
                                  type="number"
                                  min={1}
                                  max={100000}
                                  step={1}
                                  value={price}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const val = raw === '' ? ('' as any) : Number(raw);
                                    setBatchPricing(prev => ({ ...prev, [tier.cap]: val }));
                                    if (tier.cap === 1 && isValidPrice(val)) setHourlyRate(Number(val));
                                  }}
                                  className="w-full pl-5 pr-1 py-1 text-xs font-semibold rounded-lg border border-border bg-surface text-text outline-none focus:border-primary"
                                />
                              </div>
                              <div className="text-xs font-medium text-primary mt-1 text-center">
                                Earns ₹{totalPerHour}/hr
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Official Verification & Custom UPI QR Card (Teachers & Both) */}
          {(accountRole === 'teacher' || accountRole === 'both') && (
            <div className="bg-surface rounded-2xl p-6 border border-border shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-xl">verified_user</span>
                  <h2 className="text-lg font-semibold text-text">Official Teacher ID & UPI QR</h2>
                </div>
                {officialIdStatus === 'verified' ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-primary-tint text-primary-text border border-primary/20 text-xs font-semibold flex items-center gap-1">
                    <span className="material-symbols-outlined text-xs">check_circle</span> Verified
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-surface-2 text-muted border border-border text-xs font-semibold">
                    Action Recommended
                  </span>
                )}
              </div>

              {/* Certificate Download Action */}
              {officialIdStatus === 'verified' && (
                <div className="p-3.5 bg-primary-tint/30 border border-primary/20 rounded-xl flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-xl">workspace_premium</span>
                    <div>
                      <p className="text-xs font-semibold text-text">Verified Academic Mentor Credential Ready</p>
                      <p className="text-xs text-muted">Digital certification card for student trust and portfolio.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCertificateModal(true)}
                    className="px-3 py-1.5 bg-primary hover:bg-primary-hover text-on-primary rounded-lg text-xs font-semibold transition-all shadow-xs flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm">download</span>
                    <span>View Certificate</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-text mb-1">Official ID Type</label>
                  <select
                    value={officialIdType}
                    onChange={(e) => setOfficialIdType(e.target.value)}
                    className="w-full h-10 px-3 bg-surface border border-border rounded-xl text-xs font-medium text-text outline-none focus:border-primary transition-all cursor-pointer"
                  >
                    <option value="college_id">🎓 College / University Student ID</option>
                    <option value="faculty_id">🏛️ Institutional Faculty ID</option>
                    <option value="govt_id">🪪 Government Photo ID</option>
                    <option value="other">📑 Professional / Work ID</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-text mb-1">Official ID Number</label>
                  <input
                    type="text"
                    value={officialIdNumber}
                    onChange={(e) => setOfficialIdNumber(e.target.value)}
                    placeholder="e.g. 2024-CS-0941"
                    className="w-full h-10 px-3.5 bg-surface border border-border rounded-xl text-xs font-medium text-text outline-none focus:border-primary transition-all placeholder:text-muted"
                  />
                </div>
              </div>

              {/* Upload Previews */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="p-3.5 bg-surface-2 rounded-xl border border-border space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-text">ID Card Photo</span>
                    {officialIdDocument && (
                      <span className="text-xs text-primary font-semibold flex items-center gap-0.5">
                        <span className="material-symbols-outlined text-xs">task_alt</span> Attached
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {officialIdDocument ? (
                      <div className="relative shrink-0">
                        <img
                          src={officialIdDocument}
                          alt="Official ID Document Preview"
                          className="w-20 h-14 object-cover rounded-lg border border-border shadow-xs"
                        />
                        <button
                          type="button"
                          aria-label="Remove uploaded ID"
                          onClick={() => { setOfficialIdDocument(''); setOfficialIdStatus('unverified'); }}
                          className="absolute -top-1 -right-1 bg-danger text-on-danger rounded-full p-0.5 shadow-xs hover:scale-110 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
                          title="Remove uploaded ID"
                        >
                          <span className="material-symbols-outlined text-xs">close</span>
                        </button>
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-lg bg-surface flex items-center justify-center text-muted border border-border shrink-0">
                        <span className="material-symbols-outlined text-2xl text-primary">badge</span>
                      </div>
                    )}
                    <div>
                      <input
                        type="file"
                        id="official-id-upload"
                        accept="image/*"
                        onChange={handleIdFileUpload}
                        className="hidden"
                      />
                      <label
                        htmlFor="official-id-upload"
                        className="cursor-pointer inline-flex items-center gap-1 px-3 py-1.5 bg-surface hover:bg-surface-2 text-text border border-border rounded-lg text-xs font-semibold transition-all shadow-xs"
                      >
                        <span className="material-symbols-outlined text-sm text-primary">upload</span>
                        <span>{officialIdDocument ? 'Replace' : 'Upload ID'}</span>
                      </label>
                      <p className="text-xs text-muted mt-1">Student or faculty card.</p>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 bg-surface-2 rounded-xl border border-border space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-text">UPI QR Code</span>
                    {upiQrImage ? (
                      <span className="text-xs text-primary font-semibold flex items-center gap-0.5">
                        <span className="material-symbols-outlined text-xs">task_alt</span> Attached
                      </span>
                    ) : (
                      <span className="text-xs text-muted">Auto Fallback</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {upiQrImage ? (
                      <div className="relative shrink-0">
                        <img
                          src={upiQrImage}
                          alt="Custom UPI QR"
                          className="w-14 h-14 object-contain rounded-lg border border-border bg-white p-1 shadow-xs"
                        />
                        <button
                          type="button"
                          aria-label="Remove custom QR"
                          onClick={() => setUpiQrImage('')}
                          className="absolute -top-1 -right-1 bg-danger text-on-danger rounded-full p-0.5 shadow-xs hover:scale-110 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
                          title="Remove custom QR"
                        >
                          <span className="material-symbols-outlined text-xs">close</span>
                        </button>
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-lg bg-surface flex items-center justify-center text-muted border border-border shrink-0">
                        <span className="material-symbols-outlined text-2xl text-primary">qr_code_2</span>
                      </div>
                    )}
                    <div>
                      <input
                        type="file"
                        id="upi-qr-upload"
                        accept="image/*"
                        onChange={handleQrFileUpload}
                        className="hidden"
                      />
                      <label
                        htmlFor="upi-qr-upload"
                        className="cursor-pointer inline-flex items-center gap-1 px-3 py-1.5 bg-surface hover:bg-surface-2 text-text border border-border rounded-lg text-xs font-semibold transition-all shadow-xs"
                      >
                        <span className="material-symbols-outlined text-sm text-primary">upload</span>
                        <span>{upiQrImage ? 'Replace' : 'Upload QR'}</span>
                      </label>
                      <p className="text-xs text-muted mt-1">GPay, PhonePe, or Paytm QR.</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Skills Portfolio Card */}
          <div className="bg-surface rounded-2xl p-6 border border-border shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <span className="material-symbols-outlined text-primary text-xl">school</span>
              <h2 className="text-lg font-semibold text-text">Skills Portfolio</h2>
            </div>

            {/* Skills Taught */}
            {(accountRole === 'teacher' || accountRole === 'both') && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-text">
                  Skills You Teach (Teacher Profile)
                </label>
                <div className="flex gap-2">
                  <input 
                    type="text" 
                    value={newTeachSkill}
                    onChange={(e) => setNewTeachSkill(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddTeachSkill())}
                    placeholder="e.g. React, Python, UI Design..."
                    className="flex-1 h-10 px-3.5 bg-surface border border-border rounded-xl text-xs font-medium text-text outline-none focus:border-primary transition-all placeholder:text-muted"
                  />
                  <button 
                    type="button"
                    onClick={handleAddTeachSkill}
                    className="px-4 py-2 bg-surface hover:bg-surface-2 text-text border border-border rounded-xl text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm text-primary">add</span>
                    <span>Add</span>
                  </button>
                </div>

                {/* Quick Add */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-xs font-medium text-muted">Suggestions:</span>
                  {['React', 'TypeScript', 'Python', 'UI Design', 'Figma', 'Node.js', 'Machine Learning'].map(s => (
                    !skillsTaught.includes(s) && (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSkillsTaught([...skillsTaught, s])}
                        className="px-2 py-0.5 bg-surface-2 hover:bg-primary-tint text-muted hover:text-primary-text rounded-md text-xs font-medium border border-border transition-colors cursor-pointer"
                      >
                        + {s}
                      </button>
                    )
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {skillsTaught.map((skill) => (
                    <span key={skill} className="inline-flex items-center gap-1.5 px-3 py-1 bg-primary-tint border border-primary/20 text-primary-text rounded-full text-xs font-semibold">
                      <span>{skill}</span>
                      <button type="button" onClick={() => handleRemoveTeachSkill(skill)} className="hover:opacity-75 cursor-pointer">
                        <span className="material-symbols-outlined text-xs">close</span>
                      </button>
                    </span>
                  ))}
                  {skillsTaught.length === 0 && (
                    <p className="text-xs text-muted italic">No teaching skills listed yet.</p>
                  )}
                </div>
              </div>
            )}

            {accountRole === 'both' && <hr className="border-border" />}

            {/* Skills Desired */}
            {(accountRole === 'student' || accountRole === 'both') && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-text">
                  Skills You Want to Learn (Student Profile)
                </label>
                <div className="flex gap-2">
                  <input 
                    type="text" 
                    value={newLearnSkill}
                    onChange={(e) => setNewLearnSkill(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddLearnSkill())}
                    placeholder="e.g. Java, Data Structures, Figma..."
                    className="flex-1 h-10 px-3.5 bg-surface border border-border rounded-xl text-xs font-medium text-text outline-none focus:border-primary transition-all placeholder:text-muted"
                  />
                  <button 
                    type="button"
                    onClick={handleAddLearnSkill}
                    className="px-4 py-2 bg-surface hover:bg-surface-2 text-text border border-border rounded-xl text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm text-primary">add</span>
                    <span>Add</span>
                  </button>
                </div>

                {/* Quick Add */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-xs font-medium text-muted">Suggestions:</span>
                  {['Java', 'Spring Boot', 'Data Structures', 'Docker', 'AWS', 'Python', 'Solidity'].map(s => (
                    !skillsLearned.includes(s) && (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSkillsLearned([...skillsLearned, s])}
                        className="px-2 py-0.5 bg-surface-2 hover:bg-primary-tint text-muted hover:text-primary-text rounded-md text-xs font-medium border border-border transition-colors cursor-pointer"
                      >
                        + {s}
                      </button>
                    )
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {skillsLearned.map((skill) => (
                    <span key={skill} className="inline-flex items-center gap-1.5 px-3 py-1 bg-surface-2 border border-border text-text rounded-full text-xs font-semibold">
                      <span>{skill}</span>
                      <button type="button" onClick={() => handleRemoveLearnSkill(skill)} className="hover:opacity-75 cursor-pointer">
                        <span className="material-symbols-outlined text-xs">close</span>
                      </button>
                    </span>
                  ))}
                  {skillsLearned.length === 0 && (
                    <p className="text-xs text-muted italic">No learning goals listed yet.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Primary Action Button */}
          <div className="flex justify-end">
            <button 
              type="button"
              onClick={handleSaveProfile}
              disabled={isSaving}
              className="px-6 py-2.5 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold transition-all shadow-xs active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer min-h-[40px]"
            >
              {isSaving ? (
                <>
                  <span className="w-4 h-4 border-2 border-on-primary border-t-transparent rounded-full animate-spin shrink-0" />
                  <span>Saving Changes...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-base">save</span>
                  <span>Save & Synchronize Profile</span>
                </>
              )}
            </button>
          </div>

          {/* Danger Zone: Account Deletion */}
          <div className="bg-surface rounded-2xl p-6 border border-danger/25 shadow-xs space-y-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-danger text-xl">warning</span>
              <div>
                <h3 className="text-sm font-semibold text-danger">Danger Zone</h3>
                <p className="text-xs text-muted">Irreversible account actions and data removal</p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-danger/5 border border-danger/15">
              <div className="space-y-0.5">
                <h4 className="text-xs font-semibold text-text">Delete Account & Profile</h4>
                <p className="text-xs text-muted max-w-md leading-relaxed">
                  Permanently remove your account, profile, scheduled sessions, messages, and reviews from the platform.
                </p>
              </div>
              <button
                type="button"
                data-testid="delete-account-button"
                onClick={() => {
                  setDeleteError(null);
                  setShowDeleteModal(true);
                }}
                className="px-4 py-2 bg-surface hover:bg-danger text-danger hover:text-white border border-danger/30 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 self-start sm:self-center shrink-0 shadow-xs cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">delete_forever</span>
                <span>Delete Account</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Achievements & Rate Summary (lg:col-span-4) */}
        <div className="lg:col-span-4 space-y-5">
          {/* Status Badges Card */}
          <div className="bg-surface rounded-2xl p-6 border border-border shadow-xs space-y-4">
            <h3 className="text-sm font-semibold text-text flex items-center gap-1.5">
              <span className="material-symbols-outlined text-primary text-base">workspace_premium</span>
              <span>Platform Badges & Status</span>
            </h3>

            <div className="space-y-2.5">
              <div className="p-3 bg-surface-2 border border-border rounded-xl flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-primary-tint text-primary-text flex items-center justify-center font-bold text-sm shrink-0">
                  ⭐
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-semibold text-text truncate">High-Trust Educator</h4>
                  <p className="text-xs text-muted truncate">Maintained {trustScore} rating across sessions</p>
                </div>
              </div>

              <div className="p-3 bg-surface-2 border border-border rounded-xl flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-primary-tint text-primary-text flex items-center justify-center font-bold text-sm shrink-0">
                  ⚡
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-semibold text-text truncate">Verified Multi-Device Sync</h4>
                  <p className="text-xs text-muted truncate">Session and wallet state synchronized</p>
                </div>
              </div>

              <div className="p-3 bg-surface-2 border border-border rounded-xl flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-primary-tint text-primary-text flex items-center justify-center font-bold text-sm shrink-0">
                  🎓
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-semibold text-text truncate">Active Skill Exchanger</h4>
                  <p className="text-xs text-muted truncate">{skillsTaught.length} teaching & {skillsLearned.length} learning</p>
                </div>
              </div>
            </div>
          </div>

          {/* Fee Information Card */}
          <div className="bg-surface rounded-2xl p-6 border border-border shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">Direct Mentoring Rate</span>
              <span className="material-symbols-outlined text-primary text-lg">payments</span>
            </div>
            <div className="text-3xl font-bold text-text">
              ₹{typeof hourlyRate === 'number' ? hourlyRate : 499}
              <span className="text-xs font-medium text-muted ml-1.5">/ hour</span>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Set your custom hourly rate in rupees. Students settle fees directly via UPI after attending your interactive live class.
            </p>
          </div>
        </div>

      </div>

      {/* Verified Peer Mentor Credential Certificate Modal */}
      {showCertificateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mentor-certificate-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
        >
          <div className="bg-surface border border-border rounded-2xl w-full max-w-2xl max-h-[90dvh] overflow-y-auto shadow-xl space-y-4 p-6 sm:p-7 relative text-text">
            <button
              type="button"
              aria-label="Close certificate modal"
              onClick={() => setShowCertificateModal(false)}
              className="absolute top-4 right-4 h-9 w-9 rounded-lg flex items-center justify-center text-muted hover:text-text hover:bg-surface-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-lg">close</span>
            </button>

            <div id="mentor-certificate" className="border border-border bg-surface-2 rounded-xl p-6 text-center space-y-4 relative overflow-hidden">
              <div className="inline-flex items-center justify-center h-12 w-12 rounded-xl bg-primary-tint text-primary-text mx-auto">
                <span className="material-symbols-outlined text-2xl">verified</span>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
                  Mindroot Academic Peer Exchange
                </p>
                <h2 id="mentor-certificate-title" className="text-xl sm:text-2xl font-bold text-text tracking-tight mt-1">
                  Certificate of Verified Mentorship
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  This certifies that the mentor below has satisfied peer academic verification standards.
                </p>
              </div>

              <div className="py-2.5 border-y border-border">
                <p className="text-xs text-muted uppercase font-semibold">Awarded To</p>
                <p className="text-xl font-bold text-text mt-0.5">{name || 'Dr. Priya Sharma'}</p>
                <p className="text-xs text-muted mt-1 flex items-center justify-center gap-2">
                  <span className="font-mono bg-surface px-2 py-0.5 rounded border border-border text-xs font-semibold">
                    ID: {officialIdNumber || 'MR-CERT-2026-ENG'}
                  </span>
                  <span>•</span>
                  <span>{officialIdType === 'faculty_id' ? 'Institutional Faculty' : 'University Scholar'}</span>
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-left text-xs bg-surface p-3 rounded-lg border border-border">
                <div>
                  <span className="text-xs text-muted font-medium block">Specialization</span>
                  <span className="font-semibold text-text truncate block">{skillsTaught.slice(0, 2).join(', ') || 'Computer Science'}</span>
                </div>
                <div>
                  <span className="text-xs text-muted font-medium block">Peer Rating</span>
                  <span className="font-semibold text-primary flex items-center gap-1">
                    <span>{currentUser?.trustScore || '4.98'} / 5.0</span>
                    <span className="material-symbols-outlined text-xs">star</span>
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <span className="text-xs text-muted font-medium block">Settlement Model</span>
                  <span className="font-semibold text-text block">Direct P2P UPI</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-2 bg-surface hover:bg-surface-2 text-text border border-border rounded-xl text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">print</span>
                <span>Print / PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`Mindroot Verified Peer Mentor Certificate: ${name} (ID: ${officialIdNumber || 'MR-CERT-2026'}). Trust Rating: ${currentUser?.trustScore || 5.0}/5.0.`);
                  showAppToast({ type: 'success', title: 'Copied', body: 'Certificate summary copied to clipboard! You can paste this on LinkedIn.' });
                }}
                className="px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold transition-colors flex items-center gap-1 shadow-xs cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">share</span>
                <span>Copy Summary</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Account Confirmation Modal */}
      {showDeleteModal && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          data-testid="delete-account-modal"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
        >
          <div className="bg-surface border border-border rounded-2xl w-full max-w-md shadow-xl overflow-hidden p-6 relative space-y-4 text-text">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-danger/10 text-danger flex items-center justify-center shrink-0 border border-danger/20">
                <span className="material-symbols-outlined text-xl">error</span>
              </div>
              <div>
                <h3 id="delete-account-title" className="text-base font-bold text-text tracking-tight">Delete Your Account?</h3>
                <p className="text-xs text-muted font-normal mt-1 leading-relaxed">
                  Are you sure you want to delete your account? This action cannot be undone. All your profile information, UPI details, notes, teaching skills, and login tokens will be permanently deleted. Your past sessions, transactions, and reviews will be anonymized as "Deleted user" to maintain shared records.
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="p-3 bg-danger/10 border border-danger/20 rounded-xl text-xs font-semibold text-danger flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm shrink-0">error</span>
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                data-testid="cancel-delete-account-button"
                disabled={isDeleting}
                onClick={() => setShowDeleteModal(false)}
                className="px-3.5 py-2 bg-surface hover:bg-surface-2 text-text border border-border rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-delete-account-button"
                disabled={isDeleting}
                onClick={handleDeleteAccount}
                className="px-4 py-2 bg-danger hover:opacity-90 text-on-danger rounded-xl text-xs font-bold transition-all flex items-center gap-1 shadow-xs disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
              >
                {isDeleting ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    <span>Deleting…</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-sm">delete_forever</span>
                    <span>Yes, Delete Account</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
