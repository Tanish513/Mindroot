import { useState, useEffect, useCallback, useMemo } from 'react';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { api } from '../lib/api';
import { useAppStore } from '../store/useAppStore';

const ENDORSEMENT_CHIPS = [
  'Punctual',
  'Respectful Learner',
  'Active Listener',
  'Clear Explanations',
  'Patient',
  'Deep Knowledge',
  'Well-Prepared',
  'Engaging'
];

function StarRating({
  rating,
  interactive = false,
  onChange
}: {
  rating: number;
  interactive?: boolean;
  onChange?: (r: number) => void;
}) {
  const [hovered, setHovered] = useState(0);
  const display = hovered || rating;
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map(star => (
        <button
          key={star}
          type="button"
          className={`material-symbols-outlined text-2xl transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            interactive ? 'cursor-pointer hover:scale-110 active:scale-95 min-w-[32px] min-h-[32px] inline-flex items-center justify-center' : 'cursor-default'
          } ${star <= display ? 'text-accent-text' : 'text-border'}`}
          style={{ fontVariationSettings: star <= display ? "'FILL' 1" : "'FILL' 0" }}
          onMouseEnter={() => interactive && setHovered(star)}
          onMouseLeave={() => interactive && setHovered(0)}
          onClick={() => interactive && onChange?.(star)}
          disabled={!interactive}
          aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
        >
          star
        </button>
      ))}
    </div>
  );
}

export function Feedback() {
  const currentUser = useAppStore(state => state.currentUser);
  const setCurrentUser = useAppStore(state => state.setCurrentUser);
  const searchQuery = useAppStore(state => state.searchQuery);
  const role = useAppStore(state => state.role);

  const [rating, setRating] = useState(0);
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [testimonial, setTestimonial] = useState('');
  const [reviews, setReviews] = useState<any[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [submittingError, setSubmittingError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [peers, setPeers] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [targetUserId, setTargetUserId] = useState('');
  const [selectedTopic, setSelectedTopic] = useState('React Fundamentals');

  const isStudentRole = role === 'student';
  const reliabilityScore = Math.min(100, Math.round((currentUser?.trustScore ?? 5.0) * 20));

  const filteredReviews = reviews.filter(r => {
    if (searchQuery.trim() === '') return true;
    const query = searchQuery.toLowerCase();
    const authorMatch = r.author?.name?.toLowerCase().includes(query);
    const topicMatch = r.topic?.toLowerCase().includes(query);
    const quoteMatch = r.quote?.toLowerCase().includes(query);
    const chipMatch = Array.isArray(r.chips) && r.chips.some((c: string) => c.toLowerCase().includes(query));
    return authorMatch || topicMatch || quoteMatch || chipMatch;
  });

  const loadReviews = useCallback(() => {
    if (!currentUser) return;
    api.getReviews(currentUser.id)
      .then(setReviews)
      .catch(console.error);
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) {
      api.getMe().then(setCurrentUser).catch(console.error);
    }
    Promise.all([
      api.getPeers().catch(() => []),
      api.getSessions().catch(() => [])
    ]).then(([peersData, sessionsData]) => {
      setPeers(Array.isArray(peersData) ? peersData : []);
      setSessions(Array.isArray(sessionsData) ? sessionsData : []);
    }).catch(console.error);
  }, [currentUser, setCurrentUser]);

  // Filter peers to only those with verified sessions (confirmed, completed, or live)
  const verifiedPeers = useMemo(() => {
    if (!currentUser) return [];
    const verifiedStatuses = new Set(['confirmed', 'completed', 'live']);
    const verifiedPartnerIds = new Set<string>();

    sessions.forEach(s => {
      if (!s || !verifiedStatuses.has(s.status)) return;
      const isTeacher = s.teacherId === currentUser.id || s.teacher?.id === currentUser.id;
      const isStudent = s.studentId === currentUser.id || s.student?.id === currentUser.id ||
        (Array.isArray(s.students) && s.students.some((st: any) => (st.id || st) === currentUser.id));

      if (isTeacher) {
        if (s.studentId && s.studentId !== currentUser.id) verifiedPartnerIds.add(s.studentId);
        if (s.student?.id && s.student.id !== currentUser.id) verifiedPartnerIds.add(s.student.id);
        if (Array.isArray(s.students)) {
          s.students.forEach((st: any) => {
            const sid = st.id || st;
            if (sid && sid !== currentUser.id) verifiedPartnerIds.add(sid);
          });
        }
      } else if (isStudent) {
        const tid = s.teacherId || s.teacher?.id;
        if (tid && tid !== currentUser.id) verifiedPartnerIds.add(tid);
      }
    });

    const list: any[] = [];
    const seen = new Set<string>();

    verifiedPartnerIds.forEach(pId => {
      if (seen.has(pId)) return;
      seen.add(pId);
      const found = peers.find(p => p.id === pId);
      if (found) {
        list.push(found);
      } else {
        const partnerSession = sessions.find(s => s.teacherId === pId || s.teacher?.id === pId || s.studentId === pId || s.student?.id === pId);
        const name = (partnerSession?.teacherId === pId ? partnerSession?.teacher?.name : partnerSession?.student?.name) || 'Verified Peer';
        list.push({ id: pId, name });
      }
    });

    return list;
  }, [currentUser, peers, sessions]);

  // Keep targetUserId in sync with verifiedPeers
  useEffect(() => {
    if (verifiedPeers.length > 0) {
      if (!targetUserId || !verifiedPeers.some(p => p.id === targetUserId)) {
        setTargetUserId(verifiedPeers[0].id);
      }
    } else {
      setTargetUserId('');
    }
  }, [verifiedPeers, targetUserId]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const toggleChip = (chip: string) => {
    setSelectedChips(prev => prev.includes(chip) ? prev.filter(c => c !== chip) : [...prev, chip]);
  };

  const handleSubmit = async () => {
    if (rating === 0 || !currentUser || !targetUserId || isSubmitting) return;

    setIsSubmitting(true);
    setSubmittingError('');
    setSubmitted(false);

    try {
      await api.postReview({
        authorId: currentUser.id,
        targetId: targetUserId,
        topic: selectedTopic || 'Peer Mentoring Session',
        rating,
        quote: testimonial.trim() || 'Excellent session!',
        chips: selectedChips
      });

      setSubmitted(true);
      setRating(0);
      setSelectedChips([]);
      setTestimonial('');
      loadReviews();
      api.getMe().then(setCurrentUser).catch(console.error);
    } catch (err: any) {
      console.error('Failed to submit review:', err);
      setSubmittingError(err?.message || 'Failed to submit feedback. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto space-y-6 px-4 sm:px-6 pb-12">
      {/* Header Hero Card */}
      <div className="relative overflow-hidden rounded-2xl bg-surface border border-border p-6 md:p-8 shadow-xs">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-2 text-text border border-border text-xs font-semibold tracking-wide uppercase">
            <span className="material-symbols-outlined text-sm text-primary">rate_review</span>
            Peer Trust & Endorsements
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-text tracking-tight">
            {isStudentRole ? 'Feedback & Peer Reliability' : 'Feedback & Trust Hub'}
          </h1>
          <p className="text-sm text-muted leading-relaxed">
            {isStudentRole 
              ? 'Track your session attendance and peer conduct score, and endorse your learning partners.' 
              : 'Track your student ratings, review testimonials, and submit post-session feedback.'}
          </p>
        </div>
      </div>

      {/* Main Grid: Score Summary (35%) + Rate Session Form (65%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        
        {/* Score & Trust Card (lg:col-span-5) */}
        <div className="lg:col-span-5 bg-surface border border-border rounded-2xl p-6 shadow-xs flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted uppercase tracking-wider">
                {isStudentRole ? 'Peer Reliability Score' : 'Overall Teaching Rating'}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary-tint text-primary-text border border-primary/20">
                <span className="material-symbols-outlined text-[14px]">verified</span>
                Verified
              </span>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="text-4xl sm:text-5xl font-bold text-text tracking-tight">
                {isStudentRole ? `${reliabilityScore}%` : (currentUser?.trustScore ?? 5.0).toFixed(2)}
              </span>
              <span className="text-xs text-muted font-medium">
                {isStudentRole ? 'Attendance & Conduct' : '/ 5.0 Star Rating'}
              </span>
            </div>

            {/* Visual Rating Indicator */}
            {!isStudentRole && (
              <div className="pt-1">
                <StarRating rating={Math.round(currentUser?.trustScore || 5)} />
              </div>
            )}

            {/* Progress Bar */}
            <div className="space-y-1.5 pt-2">
              <div className="flex justify-between text-xs text-muted font-medium">
                <span>{isStudentRole ? 'Session Completion Rate' : 'Student Satisfaction'}</span>
                <span className="font-semibold text-text">
                  {isStudentRole ? `${reliabilityScore}%` : `${Math.round(((currentUser?.trustScore ?? 5.0) / 5) * 100)}%`}
                </span>
              </div>
              <div className="w-full h-2 bg-surface-2 rounded-full overflow-hidden">
                <div 
                  className="h-full rounded-full bg-primary transition-all duration-500" 
                  style={{ width: `${isStudentRole ? reliabilityScore : (((currentUser?.trustScore || 5) / 5) * 100)}%` }} 
                />
              </div>
            </div>

            <p className="text-xs text-muted leading-relaxed">
              Calculated across <strong className="text-text font-semibold">{reviews.length}</strong> verified peer learning exchanges.
            </p>
          </div>

          {/* Endorsement Tags */}
          <div className="pt-4 border-t border-border">
            <span className="text-xs font-semibold text-muted block mb-2">Platform Badges</span>
            <div className="flex flex-wrap gap-1.5">
              <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-surface-2 text-text border border-border">
                {isStudentRole ? 'Punctual Learner' : 'Verified Instructor'}
              </span>
              <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-surface-2 text-text border border-border">
                {isStudentRole ? 'Respectful Peer' : 'Clear Explanations'}
              </span>
              <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-surface-2 text-text border border-border">
                Active Contributor
              </span>
            </div>
          </div>
        </div>

        {/* Rate Recent Session Form (lg:col-span-7) */}
        <div className="lg:col-span-7 bg-surface border border-border rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
            <div>
              <h2 className="text-lg font-semibold text-text">Rate Recent Session</h2>
              <p className="text-xs text-muted mt-0.5">Submit verified review and skill endorsements for your peer.</p>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="peer-select" className="text-xs font-medium text-muted shrink-0">Peer:</label>
              {verifiedPeers.length === 0 ? (
                <span className="text-xs text-muted italic">No verified peers yet</span>
              ) : (
                <select 
                  id="peer-select"
                  data-testid="feedback-peer-select"
                  value={targetUserId}
                  onChange={e => setTargetUserId(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-border bg-surface text-xs font-semibold text-text focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all cursor-pointer"
                >
                  {verifiedPeers.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {verifiedPeers.length === 0 && (
            <div className="p-3.5 bg-surface-2 border border-border text-muted rounded-xl text-xs flex items-center gap-2">
              <span className="material-symbols-outlined text-base text-primary-text">info</span>
              <span>Complete a verified lecture or skill exchange to submit peer ratings.</span>
            </div>
          )}

          {submittingError && (
            <div data-testid="feedback-error-banner" role="alert" className="p-3.5 bg-danger/10 border border-danger/20 text-danger rounded-xl text-xs font-semibold flex items-center gap-2">
              <span className="material-symbols-outlined text-base shrink-0">error</span>
              <span>{submittingError}</span>
            </div>
          )}

          {submitted && (
            <div data-testid="feedback-success-banner" role="status" className="p-3.5 bg-primary-tint border border-primary/20 text-primary-text rounded-xl text-xs font-semibold flex items-center gap-2">
              <span className="material-symbols-outlined text-base shrink-0">check_circle</span>
              <span>Feedback submitted successfully! Thank you for rating your peer.</span>
            </div>
          )}

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="block text-xs font-semibold text-text mb-1.5">
                  Rating (Required)
                </span>
                <div className="py-1">
                  <StarRating rating={rating} interactive onChange={setRating} />
                </div>
                <p className="text-xs text-muted mt-1">
                  {rating === 0 ? 'Click a star to rate' : `${rating} out of 5 stars`}
                </p>
              </div>

              <div>
                <label htmlFor="session-topic-input" className="block text-xs font-semibold text-text mb-1.5">
                  Session Topic
                </label>
                <input 
                  id="session-topic-input"
                  type="text" 
                  value={selectedTopic}
                  onChange={e => setSelectedTopic(e.target.value)}
                  placeholder="e.g. React Fundamentals"
                  className="w-full h-10 rounded-xl border border-border bg-surface text-xs font-medium text-text px-3 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-text mb-2">
                Endorse Skills (Optional)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ENDORSEMENT_CHIPS.map(chip => {
                  const isSelected = selectedChips.includes(chip);
                  return (
                    <button
                      key={chip}
                      onClick={() => toggleChip(chip)}
                      type="button"
                      className={`px-3 py-1.5 min-h-[36px] rounded-xl border text-xs font-medium transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        isSelected
                          ? 'bg-primary-tint text-primary-text border-primary/30 shadow-xs'
                          : 'bg-surface text-muted border-border hover:bg-surface-2 hover:text-text'
                      }`}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="testimonial-input" className="block text-xs font-semibold text-text mb-1.5">
                Written Testimonial
              </label>
              <textarea
                id="testimonial-input"
                className="w-full rounded-xl border border-border bg-surface text-xs font-medium text-text p-3 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all placeholder:text-muted"
                placeholder="Share your experience working with this peer..."
                rows={3}
                value={testimonial}
                onChange={e => setTestimonial(e.target.value)}
              />
            </div>

            <div className="flex justify-end pt-2">
              <Button 
                variant="primary" 
                size="md"
                data-testid="submit-feedback-btn"
                disabled={rating === 0 || !targetUserId || isSubmitting}
                onClick={handleSubmit}
                className="min-h-[40px] px-5"
              >
                {isSubmitting ? 'Submitting…' : 'Submit Feedback'}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Wall of Reviews Section */}
      <div className="space-y-4 pt-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-text">Peer Reviews & Testimonials</h2>
          <span className="text-xs text-muted">{filteredReviews.length} review{filteredReviews.length !== 1 ? 's' : ''}</span>
        </div>

        {filteredReviews.length === 0 ? (
          <EmptyState
            compact
            icon="rate_review"
            title="No reviews found matching search"
            description="Complete sessions with peer mentors to receive verified reviews here."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {filteredReviews.map((review, i) => (
              <div 
                key={review.id || i} 
                className="bg-surface border border-border rounded-2xl p-5 shadow-xs hover:border-primary/40 transition-all flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <img 
                          src={`https://i.pravatar.cc/150?img=${(i % 10) + 10}`} 
                          className="w-9 h-9 rounded-full object-cover border border-border" 
                          alt={review.author?.name || 'Peer'} 
                        />
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-primary rounded-full ring-2 ring-surface" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm text-text truncate">
                          {review.author?.name || 'Anonymous'}
                        </h3>
                        <p className="text-xs text-muted truncate">{review.topic}</p>
                      </div>
                    </div>
                    <div className="shrink-0">
                      <StarRating rating={review.rating} />
                    </div>
                  </div>

                  <p className="text-xs text-muted leading-relaxed line-clamp-3">
                    "{review.quote}"
                  </p>
                </div>

                {Array.isArray(review.chips) && review.chips.length > 0 && (
                  <div className="flex gap-1.5 flex-wrap pt-2 border-t border-border">
                    {review.chips.map((chip: string) => (
                      <span 
                        key={chip} 
                        className="bg-surface-2 text-muted border border-border px-2 py-0.5 rounded-md text-xs font-medium"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
