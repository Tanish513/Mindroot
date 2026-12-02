import { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useSearchParams, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Avatar } from '../components/ui/Avatar';
import { api, onPeersUpdated, onMessagesUpdated, isSocketConnected } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { AISkillMatchBanner } from '../components/chat/AISkillMatchBanner';
import { UpiPaymentModal, type UpiPaymentSession } from '../components/payment/UpiPaymentModal';
import { MobileMessagesView } from '../components/mobile/MobileMessagesView';

export function Messages() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const targetPeerId = searchParams.get('peerId') || location.state?.peerId || '';

  const currentUser = useAppStore(state => state.currentUser);
  const searchQuery = useAppStore(state => state.searchQuery);
  const [peers, setPeers] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [activePeerId, setActivePeerId] = useState<string>(targetPeerId);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(true);
  const [upiSession, setUpiSession] = useState<UpiPaymentSession | null>(null);
  const [isUpiModalOpen, setIsUpiModalOpen] = useState(false);
  const [filterTab, setFilterTab] = useState<'all' | 'mentors' | 'unread'>('all');
  const [contactSearch, setContactSearch] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (targetPeerId) {
      setActivePeerId(targetPeerId);
    }
  }, [targetPeerId]);

  const loadData = useCallback(() => {
    const activeUser = currentUser || { id: 'user-guest', name: 'Guest' };
    Promise.all([api.getPeers(), api.getMessages(activeUser.id)])
      .then(([peersData, messagesData]) => {
        const rawPeers = Array.isArray(peersData) ? peersData : [];
        // Filter out logged-in user so they do not see themselves in chat contacts
        const validPeers = rawPeers.filter(p => p && p.id && (!activeUser.id || p.id !== activeUser.id));
        const validMsgs = Array.isArray(messagesData) ? messagesData : [];
        setPeers(validPeers);
        setMessages(prev => {
          // Preserve any optimistic messages that are currently sending/failed
          const pendingOpt = prev.filter(m => m.status === 'sending' || m.status === 'failed');
          const merged = [...validMsgs];
          pendingOpt.forEach(opt => {
            const alreadyDelivered = merged.some(m => 
              m.id === opt.id || 
              (m.senderId === opt.senderId && m.receiverId === opt.receiverId && m.text === opt.text)
            );
            if (!alreadyDelivered) {
              merged.push(opt);
            }
          });
          return merged;
        });
        if (validPeers.length > 0 && !activePeerId && !targetPeerId) {
          setActivePeerId(validPeers[0].id);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Failed to load messages data:', err);
        setLoading(false);
      });
  }, [currentUser, activePeerId, targetPeerId]);

  useEffect(() => {
    loadData();
    const unsubPeers = onPeersUpdated(() => {
      loadData();
    });
    const unsubMsgs = onMessagesUpdated(() => {
      const activeUser = currentUser || { id: 'user-guest', name: 'Guest' };
      api.getMessages(activeUser.id)
        .then(data => {
          if (Array.isArray(data)) {
            setMessages(prev => {
              const pendingOpt = prev.filter(m => m.status === 'sending' || m.status === 'failed');
              const merged = [...data];
              pendingOpt.forEach(opt => {
                const alreadyDelivered = merged.some(m => 
                  m.id === opt.id || 
                  (m.senderId === opt.senderId && m.receiverId === opt.receiverId && m.text === opt.text)
                );
                if (!alreadyDelivered) {
                  merged.push(opt);
                }
              });
              return merged;
            });
          }
        })
        .catch(console.error);
    });
    // Setup adaptive message polling as fallback when socket is disconnected or on idle visibility
    let lastPollAt = Date.now();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const minIntervalMs = isSocketConnected() ? 30000 : 5000;
      if (Date.now() - lastPollAt < minIntervalMs) return;
      lastPollAt = Date.now();

      const activeUser = currentUser || { id: 'user-guest', name: 'Guest' };
      api.getMessages(activeUser.id)
        .then(data => {
          if (Array.isArray(data)) {
            setMessages(prev => {
              const pendingOpt = prev.filter(m => m.status === 'sending' || m.status === 'failed');
              const merged = [...data];
              pendingOpt.forEach(opt => {
                const alreadyDelivered = merged.some(m => 
                  m.id === opt.id || 
                  (m.senderId === opt.senderId && m.receiverId === opt.receiverId && m.text === opt.text)
                );
                if (!alreadyDelivered) {
                  merged.push(opt);
                }
              });
              return merged;
            });
          }
        })
        .catch(console.error);
    }, 5000);
    return () => {
      unsubPeers();
      unsubMsgs();
      clearInterval(interval);
    };
  }, [loadData, currentUser]);

  const activePeer = peers.find(p => p.id === activePeerId);

  // Filter messages belonging to the current conversation
  const currentConversation = (Array.isArray(messages) ? messages : []).filter(m => {
    const activeUser = currentUser || { id: 'user-guest', name: 'Guest' };
    if (!activePeerId || !m) return false;
    const isSentToActive = m.senderId === activeUser.id && m.receiverId === activePeerId;
    const isRecvFromActive = m.senderId === activePeerId && m.receiverId === activeUser.id;
    return isSentToActive || isRecvFromActive;
  });

  // Auto-scroll to bottom of conversation
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentConversation.length, activePeerId]);

  const handleSend = (msgTextOverride?: string, failedIdToRemove?: string) => {
    const activeUser = currentUser || { id: 'user-guest', name: 'Guest' };
    const textToSend = msgTextOverride || inputText;
    if (!textToSend.trim() || !activePeerId) return;

    const tempId = failedIdToRemove || ('opt-msg-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6));
    const optimisticMsg = {
      id: tempId,
      senderId: activeUser.id,
      receiverId: activePeerId,
      text: textToSend,
      status: 'sending' as const,
      createdAt: new Date().toISOString()
    };

    if (failedIdToRemove) {
      setMessages(prev => prev.map(m => m.id === failedIdToRemove ? optimisticMsg : m));
    } else {
      setMessages(prev => [...(Array.isArray(prev) ? prev : []), optimisticMsg]);
      setInputText('');
    }

    const payload = {
      senderId: activeUser.id,
      receiverId: activePeerId,
      text: textToSend
    };

    api.postMessage(payload)
      .then(savedMsg => {
        if (savedMsg) {
          setMessages(prev => prev.map(m => m.id === tempId ? { ...savedMsg, status: 'sent' } : m));
        } else {
          setMessages(prev => prev.map(m => m.id === tempId ? { ...m, status: 'sent' } : m));
        }
      })
      .catch(err => {
        console.error('Failed to send message:', err);
        // Mark optimistic message as failed with retry/remove option
        setMessages(prev => prev.map(m => m.id === tempId ? { ...m, status: 'failed' } : m));
      });
  };

  const handleRemoveFailedMsg = (msgId: string) => {
    setMessages(prev => prev.filter(m => m.id !== msgId));
  };

  // Get preview of last message for each peer
  const getPeerLastMessage = (peerId: string) => {
    if (!currentUser) return 'No messages yet';
    const peerMsgs = messages.filter(m => 
      (m.senderId === currentUser.id && m.receiverId === peerId) || 
      (m.senderId === peerId && m.receiverId === currentUser.id)
    );
    if (peerMsgs.length === 0) return 'No messages yet';
    return peerMsgs[peerMsgs.length - 1].text;
  };

  const getPeerLastTime = (peerId: string) => {
    if (!currentUser) return '';
    const peerMsgs = messages.filter(m => 
      (m.senderId === currentUser.id && m.receiverId === peerId) || 
      (m.senderId === peerId && m.receiverId === currentUser.id)
    );
    if (peerMsgs.length === 0) return '';
    const lastDate = peerMsgs[peerMsgs.length - 1].createdAt;
    if (!lastDate) return '';
    const d = new Date(lastDate);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const filteredPeers = peers.filter(peer => {
    if (currentUser?.id && peer.id === currentUser.id) return false;
    
    // Search query match
    const activeQuery = (contactSearch || searchQuery).trim().toLowerCase();
    if (activeQuery) {
      const nameMatch = peer.name?.toLowerCase().includes(activeQuery);
      const lastMsg = getPeerLastMessage(peer.id).toLowerCase();
      const msgMatch = lastMsg.includes(activeQuery);
      const skillMatch = Array.isArray(peer.userSkills) && peer.userSkills.some((us: any) => us.skill?.name?.toLowerCase().includes(activeQuery));
      if (!nameMatch && !msgMatch && !skillMatch) return false;
    }

    // Category tab filter
    if (filterTab === 'mentors') {
      return peer.role === 'teacher' || (peer.hourlyRate && peer.hourlyRate > 0);
    }
    if (filterTab === 'unread') {
      return getPeerLastMessage(peer.id) !== 'No messages yet';
    }
    return true;
  });

  return (
    <div className="max-w-6xl mx-auto h-[calc(100vh-140px)] flex flex-col space-y-3 md:space-y-4">
      {/* Dedicated Mobile Chat Thread (< md) */}
      <div className="block md:hidden flex-1 min-h-0">
        <MobileMessagesView
          peers={peers}
          activePeerId={activePeerId}
          setActivePeerId={setActivePeerId}
          messages={messages}
          currentUser={currentUser}
          inputText={inputText}
          setInputText={setInputText}
          onSend={handleSend}
          onRemoveFailedMsg={handleRemoveFailedMsg}
          onOpenUpiModal={(session) => {
            setUpiSession(session);
            setIsUpiModalOpen(true);
          }}
        />
      </div>

      {/* Untouched Desktop Chat View (>= md) */}
      <div className="hidden md:flex flex-col flex-1 min-h-0 space-y-4">
        <div className="shrink-0 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-text">Messages & Coordination</h1>
            <p className="text-xs text-muted mt-0.5">Direct chat with verified peers and mentors to arrange live sessions.</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/schedule')}
              className="text-xs font-semibold flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-sm text-primary">calendar_month</span>
              <span>Open Schedule</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/live-room/practice')}
              className="text-xs font-semibold flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-sm text-emerald-500">videocam</span>
              <span>Device Check</span>
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="flex-1 flex items-center justify-center text-muted text-xs font-semibold">
            Loading conversation channels...
          </div>
        ) : (
          <div className="flex flex-1 gap-5 min-h-0">
            {/* Conversations List Panel */}
            <div className="w-80 shrink-0 bg-surface border border-border rounded-2xl overflow-hidden flex flex-col shadow-xs">
              {/* Header with Search and Filter Pills */}
              <div className="p-3.5 border-b border-border bg-surface-2/60 shrink-0 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-sm text-text">Conversations</h2>
                  <span className="text-xs font-semibold text-primary bg-primary-tint/30 px-2 py-0.5 rounded-full border border-primary/20">
                    {filteredPeers.length} Peers
                  </span>
                </div>

                {/* Local search */}
                <div className="relative">
                  <label htmlFor="messages-contact-search" className="sr-only">Search peers or skills</label>
                  <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-muted text-sm" aria-hidden="true">
                    search
                  </span>
                  <input
                    id="messages-contact-search"
                    type="text"
                    aria-label="Search peers or skills"
                    value={contactSearch}
                    onChange={e => setContactSearch(e.target.value)}
                    placeholder="Search peers or skills..."
                    className="w-full pl-8 pr-8 py-2 bg-surface border border-border rounded-xl text-xs font-medium text-text placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-colors min-h-[36px]"
                  />
                  {contactSearch && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setContactSearch('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[28px] min-h-[28px] flex items-center justify-center text-muted hover:text-text text-xs cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Filter Pills */}
                <div className="flex gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setFilterTab('all')}
                    className={`px-3 py-1.5 min-h-[32px] rounded-lg font-bold transition-all cursor-pointer ${
                      filterTab === 'all'
                        ? 'bg-primary text-on-primary shadow-xs'
                        : 'text-muted hover:text-text hover:bg-surface'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab('mentors')}
                    className={`px-3 py-1.5 min-h-[32px] rounded-lg font-bold transition-all cursor-pointer ${
                      filterTab === 'mentors'
                        ? 'bg-primary text-on-primary shadow-xs'
                        : 'text-muted hover:text-text hover:bg-surface'
                    }`}
                  >
                    Mentors
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab('unread')}
                    className={`px-3 py-1.5 min-h-[32px] rounded-lg font-bold transition-all cursor-pointer ${
                      filterTab === 'unread'
                        ? 'bg-primary text-on-primary shadow-xs'
                        : 'text-muted hover:text-text hover:bg-surface'
                    }`}
                  >
                    Active
                  </button>
                </div>
              </div>

              {/* Contact List */}
              <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-border/60">
                {filteredPeers.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted font-medium">No contacts match your query</div>
                ) : (
                  filteredPeers.map((peer) => {
                    const isSelected = activePeerId === peer.id;
                    const lastMsg = getPeerLastMessage(peer.id);
                    const lastTime = getPeerLastTime(peer.id);
                    return (
                      <button
                        key={peer.id}
                        type="button"
                        onClick={() => setActivePeerId(peer.id)}
                        className={`w-full flex items-center gap-3 p-3 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          isSelected 
                            ? 'bg-primary/10 border-l-4 border-l-primary text-primary-text font-bold' 
                            : 'hover:bg-surface-2/70 text-muted border-l-4 border-l-transparent'
                        }`}
                      >
                        <Avatar
                          name={peer.name}
                          src={peer.avatar}
                          size="md"
                          showStatus={true}
                          isOnline={true}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-center mb-0.5">
                            <span className="text-xs font-bold truncate text-text">{peer.name}</span>
                            <span className="text-xs font-semibold text-muted shrink-0">
                              {lastTime || (peer.hourlyRate ? `₹${peer.hourlyRate}/hr` : '')}
                            </span>
                          </div>
                          <div className="flex justify-between items-center">
                            <p className="text-xs text-muted truncate font-normal flex-1 pr-1">
                              {lastMsg}
                            </p>
                            {isSelected && (
                              <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Active Thread Panel */}
            <div className="flex-1 bg-surface border border-border rounded-2xl overflow-hidden flex flex-col shadow-xs min-h-0">
              {activePeer ? (
                <>
                  {/* Top Bar of Active Conversation */}
                  <div className="p-3.5 px-4 border-b border-border bg-surface-2/60 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-3">
                      <Avatar
                        name={activePeer.name}
                        src={activePeer.avatar}
                        size="lg"
                        showStatus={true}
                        isOnline={true}
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-sm font-bold text-text">{activePeer.name}</h3>
                          {activePeer.trustScore > 4.8 && (
                            <span className="material-symbols-outlined text-primary text-sm" title="Verified Peer">verified</span>
                          )}
                          <span className="px-1.5 py-0.2 rounded-md bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 text-[10px] font-bold">
                            4.9 ★
                          </span>
                        </div>
                        <span className="text-xs text-muted flex items-center gap-1.5 font-medium mt-0.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary inline-block" />
                          <span>₹{activePeer.hourlyRate || 499}/hr</span>
                          <span>•</span>
                          <span className="text-primary font-semibold">Available for Mentoring & Barter</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate('/schedule')}
                        className="text-xs py-1.5 px-3 flex items-center gap-1 font-semibold"
                        title="Book session in schedule"
                      >
                        <span className="material-symbols-outlined text-sm text-primary">calendar_month</span>
                        <span className="hidden lg:inline">Schedule</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate('/live-room/practice')}
                        className="text-xs py-1.5 px-3 flex items-center gap-1 font-semibold"
                        title="Open studio device check"
                      >
                        <span className="material-symbols-outlined text-sm text-emerald-500">videocam</span>
                        <span className="hidden lg:inline">Studio</span>
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setUpiSession({
                            id: `msg-pay-${Date.now()}`,
                            title: `Mentoring Session with ${activePeer.name}`,
                            amount: activePeer.hourlyRate || 499,
                            teacherId: activePeer.id,
                            teacherName: activePeer.name,
                            teacherAvatar: activePeer.avatar,
                            teacherUpiId: activePeer.upiId
                          });
                          setIsUpiModalOpen(true);
                        }}
                        className="text-xs py-1.5 px-3 flex items-center gap-1.5 font-bold shadow-xs"
                      >
                        <span className="material-symbols-outlined text-sm">payments</span>
                        <span>Pay ₹{activePeer.hourlyRate || 499}</span>
                      </Button>
                    </div>
                  </div>
                  
                  {/* Messages Scroll Area */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-surface-2/20 custom-scrollbar">
                    <AISkillMatchBanner
                      currentUser={currentUser}
                      peer={activePeer}
                      onProposeExchange={async (give, take) => {
                        const proposalText = `🤝 SKILL EXCHANGE PROPOSAL:\nI teach: ${give}\nYou teach: ${take}\nWould you like to schedule a 45-minute live barter session?`;
                        handleSend(proposalText);
                      }}
                    />

                    {currentConversation.length === 0 ? (
                      <div className="py-10 px-6 flex flex-col items-center justify-center text-center max-w-md mx-auto my-auto">
                        <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary mb-3 shadow-xs">
                          <span className="material-symbols-outlined text-2xl">forum</span>
                        </div>
                        <h3 className="text-sm font-bold text-text mb-1">Start a Conversation with {activePeer.name}</h3>
                        <p className="text-xs text-muted mb-4 leading-relaxed">
                          Connect directly to arrange a barter exchange, clarify homework questions, or book an interactive 1-on-1 lecture.
                        </p>
                        <div className="w-full space-y-2 text-left">
                          <p className="text-xs font-bold text-muted uppercase tracking-wider">Quick Icebreakers</p>
                          {[
                            `👋 Hi ${activePeer.name}! Are you free for a 45-minute barter session this week?`,
                            `📚 Hey! I'd like to learn more about your mentoring in this subject.`,
                            `💡 Would you be open to exchanging skills? I can help with web development!`
                          ].map((starter, sIdx) => (
                            <button
                              key={sIdx}
                              onClick={() => {
                                setInputText(starter);
                              }}
                              className="w-full p-2.5 rounded-xl bg-surface hover:bg-surface-2 border border-border text-xs text-text text-left font-medium transition-colors flex items-center justify-between group cursor-pointer shadow-2xs"
                            >
                              <span className="truncate">{starter}</span>
                              <span className="material-symbols-outlined text-sm text-primary opacity-0 group-hover:opacity-100 transition-opacity">arrow_forward</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      currentConversation.map((msg, i) => {
                        const isMe = msg.senderId === currentUser?.id;
                        const isSending = msg.status === 'sending';
                        const isFailed = msg.status === 'failed';
                        const timeStr = msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

                        return (
                          <div key={msg.id || i} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                            <div className={`max-w-[72%] px-4 py-2.5 rounded-2xl text-xs relative leading-relaxed shadow-xs ${
                              isFailed
                                ? 'bg-danger/10 text-danger border border-danger/20 rounded-tr-xs font-medium'
                                : isMe
                                  ? `bg-primary text-on-primary rounded-tr-xs font-medium ${isSending ? 'opacity-70' : ''}`
                                  : 'bg-surface text-text rounded-tl-xs border border-border font-medium'
                            }`}>
                              <p className="whitespace-pre-line">{msg.text}</p>
                              <div className={`flex items-center gap-1 text-xs mt-1 ${isMe ? 'text-on-primary/85 justify-end' : 'text-muted justify-start'}`}>
                                {timeStr && <span>{timeStr}</span>}
                                {isMe && (
                                  isSending ? (
                                    <span className="material-symbols-outlined text-xs animate-spin">schedule</span>
                                  ) : (
                                    <span className="text-xs font-bold">✓✓</span>
                                  )
                                )}
                              </div>
                            </div>
                            {isFailed && (
                              <div className="flex items-center gap-2 mt-1 text-xs font-bold text-danger">
                                <span className="flex items-center gap-0.5">
                                  <span className="material-symbols-outlined text-xs">error</span> Failed to send
                                </span>
                                <button 
                                  type="button"
                                  onClick={() => handleSend(msg.text, msg.id)}
                                  className="underline hover:opacity-80 cursor-pointer"
                                >
                                  Retry
                                </button>
                                <span>•</span>
                                <button 
                                  type="button"
                                  onClick={() => handleRemoveFailedMsg(msg.id)}
                                  className="underline hover:opacity-80 cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Micro-Actions Suggestions Bar */}
                  <div className="px-3 pt-2 pb-1 bg-surface border-t border-border/70 flex items-center gap-2 overflow-x-auto text-xs shrink-0 custom-scrollbar">
                    <span className="text-muted font-bold text-xs uppercase tracking-wider shrink-0">Quick:</span>
                    <button
                      type="button"
                      onClick={() => handleSend("🤝 Would you be open to a 45-minute barter exchange session?")}
                      className="px-2.5 py-1.5 min-h-[32px] rounded-full bg-surface-2 hover:bg-primary-tint hover:text-primary-text border border-border text-muted font-medium transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                    >
                      <span>⚡ Barter Offer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputText("📅 Are you available this week for a live cohort lecture?")}
                      className="px-2.5 py-1.5 min-h-[32px] rounded-full bg-surface-2 hover:bg-primary-tint hover:text-primary-text border border-border text-muted font-medium transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                    >
                      <span>📅 Ask Timing</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/schedule')}
                      className="px-2.5 py-1.5 min-h-[32px] rounded-full bg-surface-2 hover:bg-primary-tint hover:text-primary-text border border-border text-muted font-medium transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                    >
                      <span>🗓️ Check Slots</span>
                    </button>
                  </div>

                  {/* Composer Input Box */}
                  <div className="p-3 border-t border-border bg-surface shrink-0 flex gap-2.5 items-center">
                    <label htmlFor="desktop-message-composer" className="sr-only">Message {activePeer.name}</label>
                    <input
                      id="desktop-message-composer"
                      type="text"
                      aria-label={`Message ${activePeer.name}`}
                      value={inputText}
                      onChange={e => setInputText(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleSend()}
                      placeholder={`Type a message to ${activePeer.name}...`}
                      className="flex-1 px-4 py-2.5 bg-surface-2 border border-border rounded-xl text-xs font-medium text-text placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary focus:bg-surface transition-all min-h-[40px]"
                    />
                    <Button variant="primary" className="px-4 py-2 font-bold flex items-center gap-1" onClick={() => handleSend()}>
                      <span className="material-symbols-outlined text-sm">send</span>
                      <span>Send</span>
                    </Button>
                  </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center p-8">
                  <div className="text-center max-w-sm">
                    <div className="w-14 h-14 rounded-2xl bg-surface-2 border border-border flex items-center justify-center text-muted mx-auto mb-3">
                      <span className="material-symbols-outlined text-2xl">chat</span>
                    </div>
                    <h3 className="text-sm font-bold text-text mb-1">No conversation selected</h3>
                    <p className="text-xs text-muted">Choose a peer from the left panel to begin discussing exchanges or live sessions.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Direct UPI Payment Modal in Chat */}
      <UpiPaymentModal
        isOpen={isUpiModalOpen}
        onClose={() => setIsUpiModalOpen(false)}
        session={upiSession}
        onSuccess={(details) => {
          const payMsgText = `💳 Sent UPI payment of ₹${details.amount} (Ref: ${details.utr}${details.isDemo ? ' [Demo Mode]' : ''})`;
          handleSend(payMsgText);
          setIsUpiModalOpen(false);
        }}
      />
    </div>
  );
}
