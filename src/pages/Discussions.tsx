import { useState, useEffect, useMemo, useCallback } from 'react';
import { api, onDiscussionsUpdated } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';

export interface DiscussionComment {
  id: string;
  discussionId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  authorAvatar?: string;
  content: string;
  upvotes: string[];
  isAccepted: boolean;
  createdAt: string;
}

export interface DiscussionItem {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  authorAvatar?: string;
  title: string;
  content: string;
  tags: string[];
  upvotes: string[];
  bounty?: {
    type: 'points' | 'tokens';
    amount: number;
  };
  isAnswered: boolean;
  acceptedCommentId?: string | null;
  comments: DiscussionComment[];
  createdAt: string;
  updatedAt: string;
}

const PRESET_TAGS = ['All', 'React', 'Python', 'JavaScript', 'DSA', 'System Design', 'Backend', 'Career', 'CSS'];

export function getTagColorStyle(tag: string): string {
  const t = tag.toLowerCase().trim();
  if (['career', 'interview', 'guidance', 'resume', 'bounty'].includes(t)) {
    return 'bg-accent-tint text-accent-text border-accent/25';
  }
  return 'bg-primary-tint text-primary-text border-primary/25';
}

export function Discussions() {
  const navigate = useNavigate();
  const currentUser = useAppStore(state => state.currentUser);
  const role = useAppStore(state => state.role);
  const addNotification = useAppStore(state => state.addNotification);

  const [discussions, setDiscussions] = useState<DiscussionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTag, setSelectedTag] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortTab, setSortTab] = useState<'newest' | 'votes' | 'unanswered' | 'bounty'>('newest');
  const [selectedThread, setSelectedThread] = useState<DiscussionItem | null>(null);

  // Modal State
  const [isAskModalOpen, setIsAskModalOpen] = useState(false);
  const [askTitle, setAskTitle] = useState('');
  const [askContent, setAskContent] = useState('');
  const [askTags, setAskTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [bountyType, setBountyType] = useState<'none' | 'points' | 'tokens'>('none');
  const [bountyAmount, setBountyAmount] = useState<number>(10);
  const [submittingAsk, setSubmittingAsk] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  // Reply State
  const [replyText, setReplyText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  // Fetch discussions
  const loadDiscussions = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getDiscussions({
        tag: selectedTag !== 'All' ? selectedTag : undefined,
        search: searchQuery.trim() || undefined,
        sort: sortTab
      });
      if (Array.isArray(data)) {
        setDiscussions(data);
        if (selectedThread) {
          const fresh = data.find((d: DiscussionItem) => d.id === selectedThread.id);
          if (fresh) setSelectedThread(fresh);
        }
      }
    } catch (err) {
      console.warn('Failed to load discussions:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedTag, searchQuery, sortTab, selectedThread?.id]);

  useEffect(() => {
    loadDiscussions();

    const unsub = onDiscussionsUpdated((updatedList: DiscussionItem[]) => {
      if (Array.isArray(updatedList)) {
        setDiscussions(updatedList);
        setSelectedThread(prev => {
          if (!prev) return null;
          return updatedList.find(d => d.id === prev.id) || prev;
        });
      }
    });

    return () => unsub();
  }, [selectedTag, sortTab]);

  // Handle Search Debounce
  useEffect(() => {
    const handler = setTimeout(() => {
      loadDiscussions();
    }, 250);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Filter & sort
  const filteredDiscussions = useMemo(() => {
    let list = [...discussions];
    if (selectedTag !== 'All') {
      list = list.filter(d => Array.isArray(d.tags) && d.tags.some(t => t.toLowerCase() === selectedTag.toLowerCase()));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(d =>
        d.title?.toLowerCase().includes(q) ||
        d.content?.toLowerCase().includes(q) ||
        d.tags?.some(t => t.toLowerCase().includes(q))
      );
    }
    if (sortTab === 'votes') {
      list.sort((a, b) => (b.upvotes?.length || 0) - (a.upvotes?.length || 0));
    } else if (sortTab === 'unanswered') {
      list = list.filter(d => !d.isAnswered);
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else if (sortTab === 'bounty') {
      list = list.filter(d => d.bounty && d.bounty.amount > 0);
      list.sort((a, b) => (b.bounty?.amount || 0) - (a.bounty?.amount || 0));
    } else {
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return list;
  }, [discussions, selectedTag, searchQuery, sortTab]);

  // Upvote Discussion
  const handleVoteDiscussion = async (e: React.MouseEvent, discId: string) => {
    e.stopPropagation();
    if (!currentUser?.id) return;
    const userId = currentUser.id;

    setDiscussions(prev =>
      prev.map(d => {
        if (d.id !== discId) return d;
        const up = Array.isArray(d.upvotes) ? [...d.upvotes] : [];
        const idx = up.indexOf(userId);
        if (idx !== -1) up.splice(idx, 1);
        else up.push(userId);
        return { ...d, upvotes: up };
      })
    );

    if (selectedThread && selectedThread.id === discId) {
      const up = Array.isArray(selectedThread.upvotes) ? [...selectedThread.upvotes] : [];
      const idx = up.indexOf(userId);
      if (idx !== -1) up.splice(idx, 1);
      else up.push(userId);
      setSelectedThread({ ...selectedThread, upvotes: up });
    }

    await api.voteDiscussion(discId, userId);
  };

  // Upvote Comment
  const handleVoteComment = async (commentId: string) => {
    if (!currentUser?.id || !selectedThread) return;
    const userId = currentUser.id;

    const updatedComments = (selectedThread.comments || []).map(c => {
      if (c.id !== commentId) return c;
      const up = Array.isArray(c.upvotes) ? [...c.upvotes] : [];
      const idx = up.indexOf(userId);
      if (idx !== -1) up.splice(idx, 1);
      else up.push(userId);
      return { ...c, upvotes: up };
    });

    const updatedThread = { ...selectedThread, comments: updatedComments };
    setSelectedThread(updatedThread);
    setDiscussions(prev => prev.map(d => d.id === selectedThread.id ? updatedThread : d));

    await api.voteDiscussionComment(commentId, userId);
  };

  // Accept Answer
  const handleAcceptAnswer = async (commentId: string) => {
    if (!currentUser?.id || !selectedThread) return;
    if (selectedThread.authorId !== currentUser.id && role !== 'admin') return;

    try {
      const res = await api.acceptDiscussionAnswer(selectedThread.id, commentId, currentUser.id);
      if (res?.success) {
        const updatedComments = (selectedThread.comments || []).map(c => ({
          ...c,
          isAccepted: c.id === commentId
        }));
        const updatedThread: DiscussionItem = {
          ...selectedThread,
          isAnswered: true,
          acceptedCommentId: commentId,
          comments: updatedComments
        };
        setSelectedThread(updatedThread);
        setDiscussions(prev => prev.map(d => d.id === selectedThread.id ? updatedThread : d));

        addNotification({
          type: 'reminder',
          title: 'Solution Verified!',
          body: 'You marked this solution as verified. Points have been transferred.',
          link: '/discussions'
        });
      }
    } catch (err: any) {
      console.error('Failed to accept answer:', err);
    }
  };

  // Submit Reply
  const handleSubmitReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !selectedThread || !currentUser) return;

    setSubmittingReply(true);
    setReplyError(null);

    try {
      const res = await api.addDiscussionComment(selectedThread.id, {
        content: replyText.trim(),
        authorId: currentUser.id,
        authorName: currentUser.name || 'Mindroot Learner',
        authorRole: role,
        authorAvatar: currentUser.avatar
      });

      if (res?.comment) {
        const newComments = [...(selectedThread.comments || []), res.comment];
        const updatedThread = { ...selectedThread, comments: newComments };
        setSelectedThread(updatedThread);
        setDiscussions(prev => prev.map(d => d.id === selectedThread.id ? updatedThread : d));
        setReplyText('');

        addNotification({
          type: 'reminder',
          title: 'Reply Posted!',
          body: 'You earned +5 Reward Points for contributing to peer discussions!',
          link: '/rewards'
        });
      }
    } catch (err: any) {
      setReplyError(err?.message || 'Failed to submit reply. Please try again.');
    } finally {
      setSubmittingReply(false);
    }
  };

  // Submit New Question
  const handleSubmitAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!askTitle.trim()) {
      setAskError('Please provide a descriptive question title.');
      return;
    }
    if (!askContent.trim()) {
      setAskError('Please provide context or details for your question.');
      return;
    }

    setSubmittingAsk(true);
    setAskError(null);

    const bounty = bountyType !== 'none' && bountyAmount > 0
      ? { type: bountyType, amount: bountyAmount }
      : undefined;

    if (bounty) {
      if (bounty.type === 'points' && (currentUser?.rewardPoints || 0) < bounty.amount) {
        setAskError(`You only have ${currentUser?.rewardPoints || 0} Reward Points available.`);
        setSubmittingAsk(false);
        return;
      }
      if (bounty.type === 'tokens' && (currentUser?.tokenBalance || 0) < bounty.amount) {
        setAskError(`You only have ${currentUser?.tokenBalance || 0} Tokens available.`);
        setSubmittingAsk(false);
        return;
      }
    }

    try {
      const created = await api.createDiscussion({
        title: askTitle.trim(),
        content: askContent.trim(),
        tags: askTags.length > 0 ? askTags : ['General'],
        bounty,
        authorId: currentUser?.id,
        authorName: currentUser?.name || 'Anonymous Student',
        authorRole: role,
        authorAvatar: currentUser?.avatar
      });

      if (created && created.id) {
        setDiscussions(prev => [created, ...prev]);
        setIsAskModalOpen(false);
        setAskTitle('');
        setAskContent('');
        setAskTags([]);
        setBountyType('none');
        setSelectedThread(created);

        addNotification({
          type: 'message',
          title: 'Question Published!',
          body: 'Your question is now visible to peer mentors on the Community Board.',
          link: '/discussions'
        });
      }
    } catch (err: any) {
      setAskError(err?.message || 'Failed to post question. Please try again.');
    } finally {
      setSubmittingAsk(false);
    }
  };

  const handleAddTag = (tag: string) => {
    const clean = tag.trim().replace(/^#/, '');
    if (clean && !askTags.includes(clean) && askTags.length < 5) {
      setAskTags([...askTags, clean]);
      setTagInput('');
    }
  };

  const handleRemoveTag = (tag: string) => {
    setAskTags(askTags.filter(t => t !== tag));
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Hero / Header Section */}
      <div className="relative overflow-hidden rounded-2xl bg-surface border border-border p-6 md:p-8 shadow-sm">
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-2 text-text border border-border text-xs font-semibold tracking-wide uppercase">
              <span className="material-symbols-outlined text-sm text-primary">forum</span>
              Peer Q&A & Community Hub
            </div>
            <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-text">
              Ask, Discuss & Master Together
            </h1>
            <p className="text-sm text-muted font-normal leading-relaxed">
              Stuck on a tricky bug or concept? Ask fellow learners and mentors, upvote verified solutions, and earn rewards for contributing.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
            <Button
              onClick={() => setIsAskModalOpen(true)}
              className="bg-primary hover:bg-primary-hover text-on-primary font-semibold px-5 py-2.5 rounded-xl shadow-sm flex items-center justify-center gap-2 min-h-[44px]"
            >
              <span className="material-symbols-outlined text-lg">add_comment</span>
              Ask a Question
            </Button>
          </div>
        </div>

        {/* Search & Tag Chips */}
        <div className="relative z-10 mt-6 pt-5 border-t border-border flex flex-col md:flex-row items-stretch md:items-center gap-4">
          <div className="relative flex-1">
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-muted text-lg">
              search
            </span>
            <input
              type="text"
              placeholder="Search discussions, topics, or code keywords..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-surface-2 border border-border rounded-xl text-sm font-normal text-text placeholder:text-muted focus:outline-none focus:border-primary min-h-[40px] transition-colors"
            />
          </div>

          {/* Quick preset chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full no-scrollbar flex-nowrap">
            {PRESET_TAGS.map(tag => {
              const isSelected = selectedTag.toLowerCase() === tag.toLowerCase();
              return (
                <button
                  key={tag}
                  onClick={() => setSelectedTag(tag)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0 min-h-[36px] ${
                    isSelected
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'bg-surface-2 hover:bg-surface text-muted hover:text-text border border-border'
                  }`}
                >
                  #{tag}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {selectedThread ? (
        /* Detailed Thread View */
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <button
              onClick={() => setSelectedThread(null)}
              className="inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-primary transition-colors cursor-pointer min-h-[36px]"
            >
              <span className="material-symbols-outlined text-base">arrow_back</span>
              Back to All Discussions
            </button>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => navigate('/marketplace')}
                className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-border hover:border-primary flex items-center gap-1.5 min-h-[36px]"
              >
                <span className="material-symbols-outlined text-sm">person_search</span>
                Book 1-on-1 Mentor
              </Button>
            </div>
          </div>

          {/* Thread Question Card */}
          <div className="bg-surface border border-border rounded-2xl p-6 md:p-8 shadow-sm space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src={selectedThread.authorAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80'}
                  alt={selectedThread.authorName}
                  className="w-11 h-11 rounded-full object-cover border border-border"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-text">{selectedThread.authorName}</span>
                    <span className="px-2 py-0.5 rounded-md text-xs font-semibold uppercase bg-primary/10 text-primary">
                      {selectedThread.authorRole}
                    </span>
                  </div>
                  <span className="text-xs text-muted font-normal">
                    Asked {new Date(selectedThread.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              </div>

              {/* Status Badges */}
              <div className="flex items-center gap-2">
                {selectedThread.bounty && selectedThread.bounty.amount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent/10 text-accent border border-accent/20 text-xs font-semibold shadow-sm">
                    <span className="material-symbols-outlined text-sm text-accent">stars</span>
                    +{selectedThread.bounty.amount} {selectedThread.bounty.type === 'tokens' ? 'Tokens' : 'Pts'} Bounty
                  </span>
                )}
                {selectedThread.isAnswered ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20 text-xs font-semibold">
                    <span className="material-symbols-outlined text-sm">check_circle</span>
                    Solved
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-2 text-muted border border-border text-xs font-semibold">
                    <span className="material-symbols-outlined text-sm">schedule</span>
                    Open
                  </span>
                )}
              </div>
            </div>

            {/* Question Title & Body */}
            <div className="space-y-3 pt-2">
              <h2 className="text-xl md:text-2xl font-bold text-text tracking-tight">
                {selectedThread.title}
              </h2>
              <div className="text-sm text-text font-normal leading-relaxed whitespace-pre-line bg-surface-2 p-5 rounded-xl border border-border font-mono">
                {selectedThread.content}
              </div>
            </div>

            {/* Tags & Upvote CTA */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-border">
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedThread.tags?.map((t, idx) => (
                  <span
                    key={idx}
                    className={`px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${getTagColorStyle(t)}`}
                  >
                    #{t}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={(e) => handleVoteDiscussion(e, selectedThread.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all min-h-[36px] ${
                    selectedThread.upvotes?.includes(currentUser?.id)
                      ? 'bg-primary text-on-primary border-primary shadow-sm'
                      : 'bg-surface-2 hover:bg-surface text-text border-border'
                  }`}
                >
                  <span className="material-symbols-outlined text-base">thumb_up</span>
                  <span>{selectedThread.upvotes?.length || 0}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Answers & Replies Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-base font-bold text-text flex items-center gap-2">
                <span>{selectedThread.comments?.length || 0} Peer Solutions & Replies</span>
              </h3>
              <span className="text-xs text-muted font-normal">
                Earn +5 Pts for contributing
              </span>
            </div>

            {/* List of Replies */}
            {selectedThread.comments && selectedThread.comments.length > 0 ? (
              <div className="space-y-3">
                {selectedThread.comments.map(comment => {
                  const isAccepted = comment.isAccepted || selectedThread.acceptedCommentId === comment.id;
                  const isAuthor = selectedThread.authorId === currentUser?.id || role === 'admin';

                  return (
                    <div
                      key={comment.id}
                      className={`rounded-2xl p-5 border transition-all ${
                        isAccepted
                          ? 'bg-primary/10 border-primary/30 shadow-sm'
                          : 'bg-surface border-border'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={comment.authorAvatar || 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=256&q=80'}
                            alt={comment.authorName}
                            className="w-9 h-9 rounded-full object-cover border border-border"
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-xs text-text">{comment.authorName}</span>
                              <span className="px-1.5 py-0.5 rounded text-xs font-semibold uppercase bg-surface-2 text-muted">
                                {comment.authorRole}
                              </span>
                              {isAccepted && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20 text-xs font-bold uppercase">
                                  <span className="material-symbols-outlined text-xs">verified</span>
                                  Accepted Solution
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-muted font-normal">
                              {new Date(comment.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>

                        {/* Actions: Accept solution or upvote */}
                        <div className="flex items-center gap-2">
                          {isAuthor && !isAccepted && (
                            <button
                              onClick={() => handleAcceptAnswer(comment.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-primary hover:bg-primary/10 border border-primary/30 transition-colors min-h-[36px]"
                              title="Mark as accepted answer"
                            >
                              <span className="material-symbols-outlined text-sm">check_circle</span>
                              Accept Solution
                            </button>
                          )}

                          <button
                            onClick={() => handleVoteComment(comment.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors min-h-[36px] ${
                              comment.upvotes?.includes(currentUser?.id)
                                ? 'bg-primary text-on-primary border-primary'
                                : 'bg-surface-2 hover:bg-surface text-text border-border'
                            }`}
                          >
                            <span className="material-symbols-outlined text-sm">thumb_up</span>
                            <span>{comment.upvotes?.length || 0}</span>
                          </button>
                        </div>
                      </div>

                      <p className="text-sm text-text font-normal leading-relaxed mt-3 whitespace-pre-line font-mono bg-surface-2 p-3.5 rounded-xl border border-border">
                        {comment.content}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-12 bg-surface rounded-2xl border border-border">
                <span className="material-symbols-outlined text-3xl text-muted mb-2">forum</span>
                <p className="text-xs font-semibold text-muted">No solutions posted yet. Be the first to share an answer!</p>
              </div>
            )}

            {/* Post Reply Box */}
            <form onSubmit={handleSubmitReply} className="bg-surface rounded-2xl border border-border p-5 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-text flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm text-primary">add_comment</span>
                Your Answer / Solution
              </h4>
              {replyError && (
                <div className="p-3 rounded-xl bg-danger/10 border border-danger/20 text-danger text-xs font-semibold">
                  {replyError}
                </div>
              )}
              <textarea
                rows={4}
                value={replyText}
                onChange={e => setReplyText(e.target.value)}
                placeholder="Type your explanation, code snippets, or reference links..."
                className="w-full p-3.5 bg-surface-2 border border-border rounded-xl text-xs md:text-sm text-text font-mono placeholder:text-muted focus:outline-none focus:border-primary transition-colors resize-y"
              />
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-muted">
                  Markdown & code block formatting supported
                </span>
                <Button
                  type="submit"
                  disabled={submittingReply || !replyText.trim()}
                  className="bg-primary hover:bg-primary-hover text-on-primary font-semibold px-4 py-2 text-xs rounded-xl flex items-center gap-1.5 min-h-[40px]"
                >
                  <span className="material-symbols-outlined text-base">send</span>
                  {submittingReply ? 'Posting...' : 'Post Solution'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : (
        /* Discussion Thread List View */
        <div className="space-y-4">
          {/* Sorting / Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-surface p-2.5 rounded-2xl border border-border">
            <div className="flex items-center gap-1">
              {[
                { id: 'newest', label: 'Recent', icon: 'schedule' },
                { id: 'votes', label: 'Most Upvoted', icon: 'trending_up' },
                { id: 'unanswered', label: 'Unanswered', icon: 'help_outline' },
                { id: 'bounty', label: 'With Bounties', icon: 'stars' }
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setSortTab(tab.id as any)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all min-h-[36px] ${
                    sortTab === tab.id
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'text-muted hover:text-text hover:bg-surface-2'
                  }`}
                >
                  <span className="material-symbols-outlined text-sm">{tab.icon}</span>
                  {tab.label}
                </button>
              ))}
            </div>

            <span className="text-xs font-semibold text-muted pr-2">
              {filteredDiscussions.length} Questions
            </span>
          </div>

          {/* Discussions Cards */}
          {loading ? (
            <div className="text-center py-16 bg-surface rounded-2xl border border-border space-y-3">
              <span className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin inline-block" />
              <p className="text-xs font-semibold text-muted">Loading discussions...</p>
            </div>
          ) : filteredDiscussions.length === 0 ? (
            <EmptyState
              icon="forum"
              title="No discussions found"
              description="Be the pioneer! Ask a question or share a problem with the community to start the discussion."
              actionLabel="Ask the First Question"
              onAction={() => setIsAskModalOpen(true)}
              suggestions={['React', 'DSA', 'Next.js', 'Python', 'System Design']}
              onSelectSuggestion={(s) => { setSelectedTag(s); setSearchQuery(''); }}
            />
          ) : (
            <div className="grid grid-cols-1 gap-3.5">
              {filteredDiscussions.map(disc => {
                const hasBounty = disc.bounty && disc.bounty.amount > 0;
                const isVoted = disc.upvotes?.includes(currentUser?.id);

                return (
                  <div
                    key={disc.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedThread(disc)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedThread(disc);
                      }
                    }}
                    className="group bg-surface hover:bg-surface-2 border border-border rounded-2xl p-5 shadow-sm transition-all cursor-pointer flex flex-col md:flex-row items-start md:items-center justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="flex items-start gap-4 flex-1">
                      {/* Upvote Pill */}
                      <button
                        type="button"
                        onClick={(e) => handleVoteDiscussion(e, disc.id)}
                        aria-label={`Upvote ${disc.title}`}
                        className={`flex flex-col items-center justify-center min-w-[48px] h-12 rounded-xl border transition-colors cursor-pointer ${
                          isVoted
                            ? 'bg-primary text-on-primary border-primary'
                            : 'bg-surface-2 hover:bg-surface text-text border-border font-semibold'
                        }`}
                      >
                        <span className="material-symbols-outlined text-base leading-none">arrow_drop_up</span>
                        <span className="text-xs font-bold leading-none">{disc.upvotes?.length || 0}</span>
                      </button>

                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm md:text-base font-semibold text-text group-hover:text-primary-text transition-colors">
                            {disc.title}
                          </h3>
                          {disc.isAnswered && (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-primary/10 text-primary-text border border-primary/20 text-xs font-semibold uppercase">
                              <span className="material-symbols-outlined text-xs">check_circle</span>
                              Solved
                            </span>
                          )}
                          {hasBounty && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-tint text-accent-text border border-accent/25 text-xs font-semibold uppercase">
                              <span className="material-symbols-outlined text-xs text-accent-text">stars</span>
                              +{disc.bounty?.amount} {disc.bounty?.type === 'tokens' ? 'Tokens' : 'Pts'}
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-muted font-normal line-clamp-2 max-w-3xl">
                          {disc.content}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {disc.tags?.map((t, idx) => (
                            <span
                              key={idx}
                              className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${getTagColorStyle(t)}`}
                            >
                              #{t}
                            </span>
                          ))}
                          <span className="text-xs text-muted font-normal ml-1">
                            by <span className="font-semibold text-text">{disc.authorName}</span> • {new Date(disc.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right side stats */}
                    <div className="flex items-center gap-3 shrink-0 self-end md:self-center">
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-2 border border-border text-xs font-semibold text-muted">
                        <span className="material-symbols-outlined text-base">chat_bubble</span>
                        <span>{disc.comments?.length || 0}</span>
                      </div>
                      <span className="material-symbols-outlined text-muted group-hover:translate-x-1 transition-transform">
                        chevron_right
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Ask Question Modal */}
      <AnimatePresence>
        {isAskModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ask-community-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-surface border border-border rounded-2xl p-6 md:p-8 max-w-2xl w-full shadow-lg max-h-[90dvh] overflow-y-auto space-y-5 custom-scrollbar text-text"
            >
              <div className="flex items-center justify-between border-b border-border pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary-text flex items-center justify-center font-bold">
                    <span className="material-symbols-outlined text-xl">help_center</span>
                  </div>
                  <div>
                    <h2 id="ask-community-title" className="text-lg font-bold text-text">Ask the Community</h2>
                    <p className="text-xs text-muted font-normal">
                      Get fast answers and mentor assistance from peer students.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close Ask Question modal"
                  onClick={() => setIsAskModalOpen(false)}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-muted hover:text-text hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="material-symbols-outlined text-xl">close</span>
                </button>
              </div>

              {askError && (
                <div role="alert" className="p-3 rounded-xl bg-danger/10 border border-danger/20 text-danger text-xs font-semibold">
                  {askError}
                </div>
              )}

              <form onSubmit={handleSubmitAsk} className="space-y-4">
                {/* Title */}
                <div className="space-y-1.5">
                  <label htmlFor="ask-question-title" className="text-xs font-semibold text-text">
                    Question Title <span className="text-danger">*</span>
                  </label>
                  <input
                    id="ask-question-title"
                    type="text"
                    required
                    placeholder="e.g. How to implement binary search trees with iterative traversal in Python?"
                    value={askTitle}
                    onChange={e => setAskTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-surface-2 border border-border rounded-xl text-xs md:text-sm font-normal text-text placeholder:text-muted focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 min-h-[40px]"
                  />
                </div>

                {/* Tags */}
                <div className="space-y-1.5">
                  <label htmlFor="ask-question-tag-input" className="text-xs font-semibold text-text">
                    Tags (Up to 5)
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5 mb-2">
                    {askTags.map(t => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 text-primary-text text-xs font-semibold"
                      >
                        #{t}
                        <button
                          type="button"
                          aria-label={`Remove tag ${t}`}
                          onClick={() => handleRemoveTag(t)}
                          className="p-0.5 rounded hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span className="material-symbols-outlined text-xs">close</span>
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      id="ask-question-tag-input"
                      type="text"
                      placeholder="Add tag (e.g. Python, React, Algorithms) and press Add"
                      value={tagInput}
                      onChange={e => setTagInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTag(tagInput);
                        }
                      }}
                      className="flex-1 px-3.5 py-2 bg-surface-2 border border-border rounded-xl text-xs font-normal text-text focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 min-h-[40px]"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => handleAddTag(tagInput)}
                      className="text-xs font-semibold px-3 py-2 rounded-xl min-h-[40px]"
                    >
                      Add Tag
                    </Button>
                  </div>
                  {/* Preset tag hints */}
                  <div className="flex flex-wrap items-center gap-1 pt-1">
                    <span className="text-xs text-muted font-semibold mr-1">Suggestions:</span>
                    {['React', 'Python', 'DSA', 'SQL', 'JavaScript'].map(hint => (
                      <button
                        key={hint}
                        type="button"
                        onClick={() => handleAddTag(hint)}
                        className="text-xs font-medium px-2 py-0.5 rounded bg-surface-2 text-muted hover:text-text hover:bg-surface border border-border"
                      >
                        +{hint}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Content */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-text">
                    Details & Code Snippet <span className="text-danger">*</span>
                  </label>
                  <textarea
                    rows={5}
                    required
                    placeholder="Describe what you are trying to accomplish, what you tried, and paste relevant code snippets..."
                    value={askContent}
                    onChange={e => setAskContent(e.target.value)}
                    className="w-full p-3.5 bg-surface-2 border border-border rounded-xl text-xs md:text-sm text-text font-mono placeholder:text-muted focus:outline-none focus:border-primary resize-y"
                  />
                </div>

                {/* Optional Bounty Card */}
                <div className="bg-surface-2 border border-border rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-accent text-lg">stars</span>
                      <span className="text-xs font-bold text-text uppercase tracking-wide">
                        Incentive Bounty (Optional)
                      </span>
                    </div>
                    <span className="text-xs text-muted">
                      Awarded to verified solution
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'none', label: 'No Bounty', icon: 'block' },
                      { id: 'points', label: 'Reward Pts', icon: 'military_tech' },
                      { id: 'tokens', label: 'Skill Tokens', icon: 'savings' }
                    ].map(b => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setBountyType(b.id as any)}
                        className={`p-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1 transition-all min-h-[44px] ${
                          bountyType === b.id
                            ? 'bg-primary/10 text-primary border-primary shadow-sm'
                            : 'bg-surface hover:bg-surface-2 text-muted border-border'
                        }`}
                      >
                        <span className="material-symbols-outlined text-base">{b.icon}</span>
                        {b.label}
                      </button>
                    ))}
                  </div>

                  {bountyType !== 'none' && (
                    <div className="flex items-center gap-3 pt-2">
                      <label className="text-xs font-semibold text-text">Bounty Amount:</label>
                      <input
                        type="number"
                        min={bountyType === 'tokens' ? 1 : 5}
                        max={bountyType === 'tokens' ? 20 : 100}
                        value={bountyAmount}
                        onChange={e => setBountyAmount(parseInt(e.target.value, 10) || 0)}
                        className="w-24 px-3 py-1.5 bg-surface border border-border rounded-xl text-xs font-semibold text-text text-center focus:outline-none focus:border-primary min-h-[36px]"
                      />
                      <span className="text-xs font-medium text-muted">
                        {bountyType === 'tokens' ? 'Tokens' : 'Points'} (Balance: {bountyType === 'tokens' ? (currentUser?.tokenBalance || 0) : (currentUser?.rewardPoints || 0)})
                      </span>
                    </div>
                  )}
                </div>

                {/* Modal Footer Actions */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setIsAskModalOpen(false)}
                    className="text-xs font-semibold px-4 py-2.5 rounded-xl min-h-[40px]"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={submittingAsk || !askTitle.trim() || !askContent.trim()}
                    className="bg-primary hover:bg-primary-hover text-on-primary font-semibold px-5 py-2.5 text-xs rounded-xl flex items-center gap-1.5 min-h-[40px]"
                  >
                    <span className="material-symbols-outlined text-base">send</span>
                    {submittingAsk ? 'Publishing...' : 'Publish Question'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default Discussions;
