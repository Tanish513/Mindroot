import { clsx } from 'clsx';

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  role?: string;
  own?: boolean;
  timestamp?: string;
}

export interface RoomChatProps {
  messages: ChatMessage[];
  chatText: string;
  setChatText: (text: string) => void;
  sendChat: () => void;
  chatOpen?: boolean;
  onClose?: () => void;
  isDrawer?: boolean;
}

export function RoomChat({
  messages,
  chatText,
  setChatText,
  sendChat,
  chatOpen = true,
  onClose,
  isDrawer = false
}: RoomChatProps) {
  if (isDrawer) {
    return (
      <div className="w-80 border-l border-border dark:border-white/[0.07] bg-surface dark:bg-[#171830] flex flex-col z-30 animate-in slide-in-from-right duration-200 h-full text-text dark:text-[#ECEBFA]">
        <div className="flex items-center justify-between border-b border-border dark:border-white/[0.07] px-4 py-3 text-text dark:text-[#ECEBFA]">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-base text-primary-text">forum</span>
            <h2 className="text-xs font-semibold">Live Chat in Fullscreen</h2>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[32px] min-w-[32px] flex items-center justify-center text-muted hover:text-text dark:text-[#A5A3C7] dark:hover:text-[#ECEBFA] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title="Close chat"
              aria-label="Close chat"
            >
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          )}
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto p-3 custom-scrollbar bg-surface-2/60 dark:bg-[#0F1020]/40">
          {messages.map(m => (
            <div
              key={m.id}
              className={clsx(
                "p-2.5 rounded-xl text-xs max-w-[90%] transition-all duration-200 shadow-2xs",
                m.own ? "ml-auto bg-primary text-on-primary font-medium" : "bg-surface dark:bg-[#202244] border border-border dark:border-white/[0.07] text-text dark:text-[#ECEBFA]"
              )}
            >
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <span className="text-xs font-semibold opacity-95">{m.sender}</span>
                {m.role && (
                  <span className={clsx(
                    "text-xs uppercase tracking-wider px-1.5 py-0.5 rounded font-medium",
                    m.own ? "bg-black/15 text-on-primary" : "bg-surface-2 dark:bg-black/20 text-muted dark:text-[#A5A3C7]"
                  )}>
                    {m.role}
                  </span>
                )}
              </div>
              <p className="whitespace-pre-wrap break-words">{m.text}</p>
            </div>
          ))}
        </div>
        <form
          onSubmit={e => {
            e.preventDefault();
            sendChat();
          }}
          className="p-2 border-t border-border dark:border-white/[0.07] flex gap-1.5 bg-surface dark:bg-[#171830]"
        >
          <input
            aria-label="Live room chat message"
            value={chatText}
            onChange={e => setChatText(e.target.value)}
            placeholder="Type message…"
            className="flex-1 rounded-lg bg-surface-2 dark:bg-[#202244] px-3 py-1.5 text-xs text-text dark:text-[#ECEBFA] border border-border dark:border-white/[0.07] placeholder:text-muted dark:placeholder:text-[#A5A3C7] font-medium focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 transition-colors"
          />
          <button
            type="submit"
            disabled={!chatText.trim()}
            className="px-3 min-h-[34px] bg-primary hover:bg-primary-hover text-on-primary disabled:opacity-40 rounded-lg text-xs font-semibold active:scale-95 transition-all cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title="Send chat message"
            aria-label="Send message"
          >
            Send
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className={clsx(
      'min-h-0 flex-1 h-full overflow-hidden transition-all duration-200 flex flex-col bg-surface dark:bg-[#171830] text-text dark:text-[#ECEBFA]',
      chatOpen ? 'flex' : 'hidden lg:flex'
    )}>
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3 custom-scrollbar bg-surface-2/60 dark:bg-[#0F1020]/30">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-4 text-muted dark:text-[#A5A3C7] space-y-1">
            <span className="material-symbols-outlined text-2xl text-muted/60 dark:text-[#A5A3C7]/60">chat_bubble_outline</span>
            <p className="text-xs font-semibold text-text dark:text-[#ECEBFA]">No messages yet</p>
            <p className="text-xs text-muted dark:text-[#A5A3C7]">Send a message to your cohort</p>
          </div>
        ) : (
          messages.map(message => (
            <div
              key={message.id}
              className={clsx(
                'max-w-[90%] rounded-xl px-3 py-2 text-xs leading-4 shadow-2xs transition-all duration-200',
                message.own 
                  ? 'ml-auto bg-primary text-on-primary font-medium rounded-tr-none' 
                  : 'bg-surface dark:bg-[#202244] border border-border dark:border-white/[0.07] text-text dark:text-[#ECEBFA] rounded-tl-none font-medium'
              )}
            >
              <div className="flex items-center justify-between gap-1 mb-0.5">
                <p className={clsx('text-xs font-semibold truncate', message.own ? 'text-on-primary/90' : 'text-primary-text')}>
                  {message.sender}
                </p>
                {message.role && (
                  <span className={clsx("text-xs uppercase tracking-wider px-1.5 py-0.5 rounded font-medium", message.own ? "bg-black/15 text-on-primary" : "bg-primary-tint text-primary-text")}>
                    {message.role}
                  </span>
                )}
              </div>
              <p className="whitespace-pre-wrap break-words">{message.text}</p>
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={event => {
          event.preventDefault();
          sendChat();
        }}
        className="flex gap-1.5 border-t border-border dark:border-white/[0.07] p-2.5 bg-surface dark:bg-[#171830] shrink-0"
      >
        <input
          aria-label="Cohort chat message"
          value={chatText}
          onChange={event => setChatText(event.target.value)}
          placeholder="Type a message…"
          className="min-w-0 flex-1 rounded-xl border border-border dark:border-white/[0.07] bg-surface-2 dark:bg-[#202244] px-3 py-2 text-xs text-text dark:text-[#ECEBFA] placeholder:text-muted dark:placeholder:text-[#A5A3C7] transition-all duration-200 focus-visible:outline-none focus-visible:border-primary focus-visible:bg-surface dark:focus-visible:bg-[#202244] focus-visible:ring-2 focus-visible:ring-primary/30 font-medium"
        />
        <button
          type="submit"
          disabled={!chatText.trim()}
          title="Send message"
          aria-label="Send message"
          className="grid h-9 w-9 min-h-[36px] min-w-[36px] place-items-center rounded-xl bg-primary text-on-primary hover:bg-primary-hover active:scale-95 transition-all duration-200 shadow-xs shrink-0 cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="material-symbols-outlined text-[16px]">send</span>
        </button>
      </form>
    </div>
  );
}
